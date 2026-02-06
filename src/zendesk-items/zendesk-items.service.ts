import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CreateItemDto, UpdateItemDto, ItemDto } from './dto/item.dto';
import { FindItemsDto, ItemsResponseDto } from './dto/find-items.dto';
import {
  ItemOptionsResponseDto,
  LinkIdOptionDto,
  ItemParentOptionDto,
  CategoryOptionDto,
  TagOptionDto,
  ItemIdOptionDto,
} from './dto/options.dto';
import {
  CreateItemViewDto,
  UpdateItemViewDto,
  ItemViewDto,
  ItemViewsResponseDto,
  SaveAsItemViewDto,
} from './dto/item-view.dto';

@Injectable()
export class ZendeskItemsService {
  private readonly logger = new Logger(ZendeskItemsService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async createItem(createItemDto: CreateItemDto): Promise<ItemDto> {
    const now = new Date();

    // Ensure category exists in item_categories table
    if (createItemDto.category) {
      await this.ensureCategoryExists(createItemDto.category);
    }

    // Ensure tags exist in item_tags table
    if (createItemDto.tags && createItemDto.tags.length > 0) {
      await this.ensureTagsExist(createItemDto.tags);
    }

    const query = `
      INSERT INTO items (
        item_ID, secondary_id, link_id, item_parent, name, notes, category, tags, missing, qty, date_created, last_modified
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
      createItemDto.item_ID || null,
      createItemDto.secondary_id || null,
      createItemDto.link_id,
      createItemDto.item_parent,
      createItemDto.name,
      createItemDto.description || null,
      createItemDto.category,
      JSON.stringify(createItemDto.tags || []),
      createItemDto.missing ? 1 : 0,
      createItemDto.qty !== undefined ? createItemDto.qty : 1,
      now,
      now,
    ];

    try {
      const result = await this.dataSource.query(query, values);
      return this.getItemById(result.insertId);
    } catch (error) {
      throw new BadRequestException('Failed to create item: ' + error.message);
    }
  }

  async findItems(findItemsDto: FindItemsDto): Promise<ItemsResponseDto> {
    const {
      search,
      item_ID,
      secondary_id,
      link_id,
      item_parent,
      category,
      tags,
      missing,
      minQty,
      maxQty,
      page = 1,
      limit,
      sort_by = 'date_created',
      sort_order = 'DESC',
    } = findItemsDto;

    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    // Build WHERE conditions
    if (search) {
      whereConditions.push(
        '(name LIKE ? OR notes LIKE ? OR category LIKE ? OR item_ID LIKE ? OR secondary_id LIKE ? OR JSON_SEARCH(tags, "one", ?) IS NOT NULL)',
      );
      queryParams.push(
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
      );
    }

    if (item_ID) {
      whereConditions.push('item_ID = ?');
      queryParams.push(item_ID);
    }

    if (secondary_id) {
      whereConditions.push('secondary_id = ?');
      queryParams.push(secondary_id);
    }

    // Hierarchical filtering for link_id and item_parent
    if (link_id && item_parent) {
      // User is filtering by both link_id and item_parent
      // We need to include items at the specified level AND all child levels

      if (item_parent === 'city') {
        // When filtering by city, include:
        // 1. Items at city level with this city
        // 2. Items at building level for buildings in this city
        // 3. Items at multiunit level for multiunits in buildings in this city
        // 4. Items at property level for properties in multiunits in this city

        whereConditions.push(`(
          (items.item_parent = 'city' AND items.link_id = ?)
          OR (items.item_parent = 'building' AND items.link_id IN (
            SELECT DISTINCT building_name FROM buildings WHERE city = ?
          ))
          OR (items.item_parent = 'multiunit' AND items.link_id IN (
            SELECT DISTINCT multiunit_id FROM multiunit_attributes WHERE city = ?
          ))
          OR (items.item_parent = 'property' AND items.link_id IN (
            SELECT DISTINCT aa.internal_name 
            FROM apartment_attributes aa
            INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
            WHERE ma.city = ?
          ))
        )`);
        queryParams.push(link_id, link_id, link_id, link_id);
      } else if (item_parent === 'building') {
        // When filtering by building, include:
        // 1. Items at building level with this building
        // 2. Items at multiunit level for multiunits in this building
        // 3. Items at property level for properties in multiunits in this building

        whereConditions.push(`(
          (items.item_parent = 'building' AND items.link_id = ?)
          OR (items.item_parent = 'multiunit' AND items.link_id IN (
            SELECT DISTINCT multiunit_id 
            FROM multiunit_attributes 
            WHERE multi_building = ?
          ))
          OR (items.item_parent = 'property' AND items.link_id IN (
            SELECT DISTINCT aa.internal_name 
            FROM apartment_attributes aa
            INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
            WHERE ma.multi_building = ?
          ))
        )`);
        queryParams.push(link_id, link_id, link_id);
      } else if (item_parent === 'multiunit') {
        // When filtering by multiunit, include:
        // 1. Items at multiunit level with this multiunit
        // 2. Items at property level for properties in this multiunit

        whereConditions.push(`(
          (items.item_parent = 'multiunit' AND items.link_id = ?)
          OR (items.item_parent = 'property' AND items.link_id IN (
            SELECT DISTINCT internal_name 
            FROM apartment_attributes 
            WHERE multiunit_id = ?
          ))
        )`);
        queryParams.push(link_id, link_id);
      } else {
        // For property level, just use exact match
        whereConditions.push('link_id = ?');
        queryParams.push(link_id);
        whereConditions.push('item_parent = ?');
        queryParams.push(item_parent);
      }
    } else if (link_id) {
      // Only link_id is provided without item_parent
      // Try to determine the type and apply hierarchical filtering

      // Check if link_id is a city
      const cityCheck = await this.dataSource.query(
        'SELECT city FROM multiunit_attributes WHERE city = ? LIMIT 1',
        [link_id],
      );

      if (cityCheck.length > 0) {
        // It's a city, apply city-level hierarchical filtering
        whereConditions.push(`(
          (items.item_parent = 'city' AND items.link_id = ?)
          OR (items.item_parent = 'building' AND items.link_id IN (
            SELECT DISTINCT building_name FROM buildings WHERE city = ?
          ))
          OR (items.item_parent = 'multiunit' AND items.link_id IN (
            SELECT DISTINCT multiunit_id FROM multiunit_attributes WHERE city = ?
          ))
          OR (items.item_parent = 'property' AND items.link_id IN (
            SELECT DISTINCT aa.internal_name 
            FROM apartment_attributes aa
            INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
            WHERE ma.city = ?
          ))
        )`);
        queryParams.push(link_id, link_id, link_id, link_id);
      } else {
        // Check if it's a building
        const buildingCheck = await this.dataSource.query(
          'SELECT building_name FROM buildings WHERE building_name = ? LIMIT 1',
          [link_id],
        );

        if (buildingCheck.length > 0) {
          // It's a building, apply building-level hierarchical filtering
          whereConditions.push(`(
            (items.item_parent = 'building' AND items.link_id = ?)
            OR (items.item_parent = 'multiunit' AND items.link_id IN (
              SELECT DISTINCT multiunit_id 
              FROM multiunit_attributes 
              WHERE multi_building = ?
            ))
            OR (items.item_parent = 'property' AND items.link_id IN (
              SELECT DISTINCT aa.internal_name 
              FROM apartment_attributes aa
              INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
              WHERE ma.multi_building = ?
            ))
          )`);
          queryParams.push(link_id, link_id, link_id);
        } else {
          // Check if it's a multiunit
          const multiunitCheck = await this.dataSource.query(
            'SELECT multiunit_id FROM multiunit_attributes WHERE multiunit_id = ? LIMIT 1',
            [link_id],
          );

          if (multiunitCheck.length > 0) {
            // It's a multiunit, apply multiunit-level hierarchical filtering
            whereConditions.push(`(
              (items.item_parent = 'multiunit' AND items.link_id = ?)
              OR (items.item_parent = 'property' AND items.link_id IN (
                SELECT DISTINCT internal_name 
                FROM apartment_attributes 
                WHERE multiunit_id = ?
              ))
            )`);
            queryParams.push(link_id, link_id);
          } else {
            // Not a city, building, or multiunit - just use exact match (likely property)
            whereConditions.push('link_id = ?');
            queryParams.push(link_id);
          }
        }
      }
    } else if (item_parent) {
      // Only item_parent is provided without link_id
      whereConditions.push('item_parent = ?');
      queryParams.push(item_parent);
    }

    if (category) {
      whereConditions.push('category = ?');
      queryParams.push(category);
    }

    if (tags) {
      // Handle tags filter - can be string (comma-separated) or array
      let tagsArray: string[];
      if (typeof tags === 'string') {
        tagsArray = tags
          .split(',')
          .map((tag) => tag.trim())
          .filter((tag) => tag);
      } else {
        tagsArray = Array.isArray(tags) ? tags : [];
      }

      if (tagsArray.length > 0) {
        // Create conditions for each tag using JSON_SEARCH
        const tagConditions = tagsArray.map(
          () => 'JSON_SEARCH(tags, "one", ?) IS NOT NULL',
        );
        whereConditions.push(`(${tagConditions.join(' OR ')})`);
        tagsArray.forEach((tag) => queryParams.push(tag));
      }
    }

    if (missing !== undefined) {
      whereConditions.push('missing = ?');
      // Convert boolean to 0 or 1 for MySQL BOOLEAN/TINYINT(1)
      queryParams.push(missing ? 1 : 0);
    }

    if (minQty !== undefined) {
      whereConditions.push('qty >= ?');
      queryParams.push(minQty);
    }

    if (maxQty !== undefined) {
      whereConditions.push('qty <= ?');
      queryParams.push(maxQty);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Count total items
    const countQuery = `SELECT COUNT(*) as total FROM items ${whereClause}`;
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Calculate pagination
    const limitNum = limit == 200 ? total : parseInt(limit.toString(), 10);
    const offset = (page - 1) * limitNum;
    const totalPages = Math.ceil(total / limitNum);
    console.log('🔍 [ITEMS QUERY] Limit:', limitNum);
    console.log('🔍 [ITEMS QUERY] Offset:', offset);
    console.log('🔍 [ITEMS QUERY] Total:', total);
    console.log('🔍 [ITEMS QUERY] Total Pages:', totalPages);
    console.log('🔍 [ITEMS QUERY] Limit:', limit);
    // Get items with pagination
    const itemsQuery = `
      SELECT 
        id,
        item_ID,
        secondary_id,
        link_id,
        item_parent,
        name,
        notes as description,
        category,
        tags,
        missing,
        qty,
        date_created as created_at,
        last_modified as updated_at
      FROM items
      ${whereClause}
      ORDER BY ${sort_by} ${sort_order}
      LIMIT ${limitNum} OFFSET ${offset}
    `;

    const items = await this.dataSource.query(itemsQuery, queryParams);

    // Parse items
    const parsedItems = items.map((item) => ({
      ...item,
      tags: this.parseTagsSafely(item.tags),
      missing: Boolean(item.missing),
      qty: item.qty || 1,
    }));

    return {
      items: parsedItems,
      total,
      page,
      limit: limit == 200 ? items.length : (limit as number),
      totalPages,
    };
  }

  async getItemById(id: number): Promise<ItemDto> {
    const query = `
      SELECT 
        id,
        item_ID,
        secondary_id,
        link_id,
        item_parent,
        name,
        notes as description,
        category,
        tags,
        missing,
        qty,
        date_created as created_at,
        last_modified as updated_at
      FROM items
      WHERE id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (!result.length) {
      throw new NotFoundException(`Item with ID ${id} not found`);
    }

    const item = result[0];
    return {
      ...item,
      tags: this.parseTagsSafely(item.tags),
      missing: Boolean(item.missing),
      qty: item.qty || 1,
    };
  }

  async updateItem(id: number, updateItemDto: UpdateItemDto): Promise<ItemDto> {
    // Check if item exists and get current values
    const existing = await this.getItemById(id);

    const updateFields: string[] = [];
    const updateValues: any[] = [];

    if (updateItemDto.item_ID !== undefined) {
      updateFields.push('item_ID = ?');
      updateValues.push(updateItemDto.item_ID);
    }

    if (updateItemDto.secondary_id !== undefined) {
      updateFields.push('secondary_id = ?');
      updateValues.push(updateItemDto.secondary_id);
    }

    if (updateItemDto.link_id !== undefined) {
      updateFields.push('link_id = ?');
      updateValues.push(updateItemDto.link_id);
    }

    if (updateItemDto.item_parent !== undefined) {
      updateFields.push('item_parent = ?');
      updateValues.push(updateItemDto.item_parent);
    }

    if (updateItemDto.name !== undefined) {
      updateFields.push('name = ?');
      updateValues.push(updateItemDto.name);
    }

    if (updateItemDto.description !== undefined) {
      updateFields.push('notes = ?');
      updateValues.push(updateItemDto.description);
    }

    if (updateItemDto.category !== undefined) {
      // Ensure category exists in item_categories table
      if (updateItemDto.category) {
        await this.ensureCategoryExists(updateItemDto.category);
      }
      updateFields.push('category = ?');
      updateValues.push(updateItemDto.category);
    }

    if (updateItemDto.tags !== undefined) {
      // Ensure tags exist in item_tags table
      if (updateItemDto.tags && updateItemDto.tags.length > 0) {
        await this.ensureTagsExist(updateItemDto.tags);
      }
      updateFields.push('tags = ?');
      updateValues.push(JSON.stringify(updateItemDto.tags || []));
    }

    if (updateItemDto.missing !== undefined) {
      updateFields.push('missing = ?');
      // Convert boolean to 0 or 1 for MySQL BOOLEAN/TINYINT(1)
      updateValues.push(updateItemDto.missing ? 1 : 0);
    }

    if (updateItemDto.qty !== undefined) {
      updateFields.push('qty = ?');
      updateValues.push(updateItemDto.qty);
    }

    if (updateFields.length === 0) {
      throw new BadRequestException('No fields to update');
    }

    updateFields.push('last_modified = ?');
    updateValues.push(new Date());
    updateValues.push(id);

    const query = `
      UPDATE items
      SET ${updateFields.join(', ')}
      WHERE id = ?
    `;

    try {
      const locationChanged =
        updateItemDto.link_id !== undefined &&
        updateItemDto.link_id !== existing.link_id;

      await this.dataSource.query(query, updateValues);

      // If location (link_id) changed, create a log entry keyed by item_ID
      if (locationChanged) {
        const now = new Date();
        const logQuery = `
          INSERT INTO logs (key_type, \`key\`, log_type, data, date)
          VALUES (?, ?, ?, ?, ?)
        `;
        const logData = {
          item_db_id: id,
          item_id: existing.item_ID || null,
          from_link_id: existing.link_id,
          to_link_id: updateItemDto.link_id,
          changed_at: now.toISOString(),
        };
        await this.dataSource.query(logQuery, [
          'items',
          existing.item_ID || String(id),
          'item_location_changed',
          JSON.stringify(logData),
          now,
        ]);
      }

      return this.getItemById(id);
    } catch (error) {
      throw new BadRequestException('Failed to update item: ' + error.message);
    }
  }

  async getItemLocationLogsById(id: number): Promise<any[]> {
    // Resolve the item's item_ID (external identifier)
    const item = await this.getItemById(id);
    const key = item.item_ID || String(id);
    const query = `
      SELECT id, key_type, \`key\`, log_type, data, date
      FROM logs
      WHERE key_type = 'items' AND \`key\` = ? AND log_type = 'item_location_changed'
      ORDER BY date DESC
    `;
    const rows = await this.dataSource.query(query, [key]);
    return rows.map((row: any) => ({
      ...row,
      data:
        typeof row.data === 'string'
          ? this.parseTagsSafely(row.data)
          : row.data,
    }));
  }

  async deleteItem(id: number): Promise<void> {
    // Check if item exists
    await this.getItemById(id);

    const query = 'DELETE FROM items WHERE id = ?';

    try {
      return await this.dataSource.query(query, [id]);
    } catch (error) {
      throw new BadRequestException('Failed to delete item: ' + error.message);
    }
  }

  async getItemsByLinkId(linkId: string): Promise<ItemDto[]> {
    const query = `
      SELECT 
        id,
        item_ID,
        secondary_id,
        link_id,
        item_parent,
        name,
        notes as description,
        category,
        tags,
        date_created as created_at,
        last_modified as updated_at
      FROM items
      WHERE link_id = ?
      ORDER BY date_created DESC
    `;

    const items = await this.dataSource.query(query, [linkId]);

    return items.map((item) => ({
      ...item,
      tags: this.parseTagsSafely(item.tags),
    }));
  }

  async getItemsByParent(itemParent: string): Promise<ItemDto[]> {
    const query = `
      SELECT 
        id,
        item_ID,
        secondary_id,
        link_id,
        item_parent,
        name,
        notes as description,
        category,
        tags,
        date_created as created_at,
        last_modified as updated_at
      FROM items
      WHERE item_parent = ?
      ORDER BY date_created DESC
    `;

    const items = await this.dataSource.query(query, [itemParent]);

    return items.map((item) => ({
      ...item,
      tags: this.parseTagsSafely(item.tags),
    }));
  }

  async getDropdownOptions(): Promise<ItemOptionsResponseDto> {
    try {
      // Query to get distinct multiunit_ids, cities, buildings, and internal_names
      // from apartment_attributes (aa) and multiunit_attributes (ma) tables
      // where show_admin_portal = true
      const linkIdQuery = `
        SELECT DISTINCT
          aa.multiunit_id,
          aa.internal_name,
          aa.building,
          ma.city,
          ma.listing_name,
          b.building_name,
          b.*
        FROM apartment_attributes aa
        INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        LEFT JOIN buildings b ON b.building_name = ma.multi_building
        WHERE aa.show_admin_portal = 1 
        AND ma.multi_show_admin_portal = 1
        ORDER BY ma.city, aa.building, aa.internal_name
      `;

      const linkIdResults = await this.dataSource.query(linkIdQuery);

      // Process results to create dropdown options
      // Separate sets for each type to avoid conflicts when names overlap
      const seenCities = new Set<string>();
      const seenBuildings = new Set<string>();
      const seenMultiunits = new Set<string>();
      const seenProperties = new Set<string>();

      // Separate arrays for each type for better organization
      const cityOptions: LinkIdOptionDto[] = [];
      const buildingOptions: LinkIdOptionDto[] = [];
      const multiunitOptions: LinkIdOptionDto[] = [];
      const propertyOptions: LinkIdOptionDto[] = [];

      linkIdResults.forEach((row) => {
        // Add city option
        if (row.city && !seenCities.has(row.city)) {
          cityOptions.push({
            value: row.city,
            label: `${row.city}`,
            type: 'city',
            context: 'City-wide items',
            // Cities have no parent
          });
          seenCities.add(row.city);
        }

        // Add building option
        if (row.building && !seenBuildings.has(row.building)) {
          buildingOptions.push({
            value: row.building,
            label: `${row.building}`,
            type: 'building',
            context: `${row.city}`,
            cityId: row.city, // Buildings belong to a city
          });
          seenBuildings.add(row.building);
        }

        // Add multiunit_id option
        if (row.multiunit_id && !seenMultiunits.has(row.multiunit_id)) {
          multiunitOptions.push({
            value: row.multiunit_id,
            label: `[${row.multiunit_id}] ${row.listing_name}`,
            type: 'multiunit',
            context: `${row.city} - ${row.building}`,
            cityId: row.city, // Multiunits belong to a city
            buildingName: row.building, // Multiunits belong to a building
          });
          seenMultiunits.add(row.multiunit_id);
        }

        // Add internal_name option
        if (row.internal_name && !seenProperties.has(row.internal_name)) {
          propertyOptions.push({
            value: row.internal_name,
            label: `${row.internal_name}`,
            type: 'property',
            context: `${row.city} - ${row.building}`,
            cityId: row.city, // Properties belong to a city
            buildingName: row.building, // Properties belong to a building
            multiunitId: row.multiunit_id, // Properties belong to a multiunit
          });
          seenProperties.add(row.internal_name);
        }
      });

      // Combine all options in hierarchical order: City → Building → Multiunit → Property
      const linkIdOptions: LinkIdOptionDto[] = [
        ...cityOptions,
        ...buildingOptions,
        ...multiunitOptions,
        ...propertyOptions,
      ];

      // Query to get all categories from item_categories table with usage count
      const categoryQuery = `
        SELECT 
          ic.name as category,
          COUNT(i.id) as count
        FROM item_categories ic
        LEFT JOIN items i ON i.category = ic.name
        GROUP BY ic.name
        ORDER BY count DESC, ic.name ASC
      `;

      const categoryResults = await this.dataSource.query(categoryQuery);
      const categoryOptions: CategoryOptionDto[] = categoryResults.map(
        (row) => ({
          value: row.category,
          label: row.category,
          count: row.count || 0,
        }),
      );

      // Query to get all tags from item_tags table with usage count
      // Count how many times each tag appears in items
      const tagsQuery = `
        SELECT 
          it.name as tag_name,
          (
            SELECT COUNT(*)
            FROM items i
            WHERE JSON_CONTAINS(i.tags, JSON_QUOTE(it.name))
          ) as count
        FROM item_tags it
        ORDER BY count DESC, it.name ASC
      `;

      const tagsResults = await this.dataSource.query(tagsQuery);
      const tagOptions: TagOptionDto[] = tagsResults.map((row) => ({
        value: row.tag_name,
        label: row.tag_name,
        count: row.count || 0,
      }));

      // Query to get distinct item_IDs from items table
      const itemIdQuery = `
        SELECT 
          item_ID,
          COUNT(*) as count
        FROM items 
        WHERE item_ID IS NOT NULL AND item_ID != ''
        GROUP BY item_ID
        ORDER BY count DESC, item_ID ASC
      `;

      const itemIdResults = await this.dataSource.query(itemIdQuery);
      const itemIdOptions: ItemIdOptionDto[] = itemIdResults.map((row) => ({
        value: row.item_ID,
        label: row.item_ID,
        count: row.count,
      }));

      // Define item parent options
      const itemParentOptions: ItemParentOptionDto[] = [
        {
          value: 'multiunit',
          label: 'Multiunit',
          description: 'Items that belong to an entire multiunit property',
        },
        {
          value: 'building',
          label: 'Building',
          description: 'Items that belong to a specific building',
        },
        {
          value: 'city',
          label: 'City',
          description: 'Items that are city-wide or location-based',
        },
        {
          value: 'property',
          label: 'Property',
          description: 'Items that belong to a specific property/unit',
        },
      ];

      return {
        linkIdOptions,
        itemParentOptions,
        categoryOptions,
        tagOptions,
        itemIdOptions,
      };
    } catch (error) {
      throw new BadRequestException(
        'Failed to fetch dropdown options: ' + error.message,
      );
    }
  }

  private parseTagsSafely(tags: any): string[] {
    if (!tags) {
      return [];
    }

    // If tags is already an array, return it
    if (Array.isArray(tags)) {
      return tags;
    }

    // If tags is a string, try to parse it as JSON
    if (typeof tags === 'string') {
      try {
        const parsed = JSON.parse(tags);
        return Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        // If JSON parsing fails, treat it as a single tag or comma-separated tags
        return tags.includes(',')
          ? tags.split(',').map((tag) => tag.trim())
          : [tags];
      }
    }

    return [];
  }

  // ===============================
  // ITEM VIEW METHODS
  // ===============================

  async createItemView(
    createItemViewDto: CreateItemViewDto,
  ): Promise<ItemViewDto> {
    const now = new Date();
    const query = `
      INSERT INTO item_views (
        name, description, filters, default_sort_field, default_sort_order,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    try {
      const result = await this.dataSource.query(query, [
        createItemViewDto.name,
        createItemViewDto.description || null,
        JSON.stringify(createItemViewDto.filters),
        createItemViewDto.default_sort_field || null,
        createItemViewDto.default_sort_order || null,
        now,
        now,
      ]);

      return this.getItemViewById(result.insertId);
    } catch (error) {
      throw new BadRequestException(
        'Failed to create item view: ' + error.message,
      );
    }
  }

  async getAllItemViews(): Promise<ItemViewsResponseDto> {
    const query = `
      SELECT v.*, COUNT(i.id) as item_count
      FROM item_views v
      LEFT JOIN items i ON 1=1
      GROUP BY v.id ORDER BY v.name ASC
    `;

    const result = await this.dataSource.query(query);

    return {
      views: result.map(this.mapItemViewToDto),
      total: result.length,
    };
  }

  async getItemViewById(id: number): Promise<ItemViewDto> {
    const query = `
      SELECT v.*, 0 as item_count
      FROM item_views v
      WHERE v.id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Item view with ID ${id} not found`);
    }

    return this.mapItemViewToDto(result[0]);
  }

  async updateItemView(
    id: number,
    updateItemViewDto: UpdateItemViewDto,
  ): Promise<ItemViewDto> {
    await this.getItemViewById(id); // Check if exists
    const now = new Date();

    const updateQuery = `
      UPDATE item_views 
      SET name = ?, description = ?, filters = ?, default_sort_field = ?,
          default_sort_order = ?, updated_at = ?
      WHERE id = ?
    `;

    try {
      await this.dataSource.query(updateQuery, [
        updateItemViewDto.name,
        updateItemViewDto.description || null,
        JSON.stringify(updateItemViewDto.filters),
        updateItemViewDto.default_sort_field || null,
        updateItemViewDto.default_sort_order || null,
        now,
        id,
      ]);

      return this.getItemViewById(id);
    } catch (error) {
      throw new BadRequestException(
        'Failed to update item view: ' + error.message,
      );
    }
  }

  async deleteItemView(id: number): Promise<void> {
    const result = await this.dataSource.query(
      'DELETE FROM item_views WHERE id = ?',
      [id],
    );

    if (result.affectedRows === 0) {
      throw new NotFoundException(`Item view with ID ${id} not found`);
    }
  }

  /**
   * Save As - Create a new view based on an existing one
   * Allows duplicating a view with modifications
   */
  async saveAsItemView(
    sourceViewId: number,
    saveAsDto: SaveAsItemViewDto,
  ): Promise<ItemViewDto> {
    // Get the source view
    const sourceView = await this.getItemViewById(sourceViewId);

    if (!sourceView) {
      throw new NotFoundException(
        `Source item view with ID ${sourceViewId} not found`,
      );
    }

    // Create new view with overrides from saveAsDto
    const newViewDto: CreateItemViewDto = {
      name: saveAsDto.name,
      description: saveAsDto.description || sourceView.description,
      filters: saveAsDto.filters || sourceView.filters,
      default_sort_field:
        saveAsDto.default_sort_field !== undefined
          ? saveAsDto.default_sort_field
          : sourceView.default_sort_field,
      default_sort_order:
        saveAsDto.default_sort_order !== undefined
          ? saveAsDto.default_sort_order
          : sourceView.default_sort_order,
    };

    // Create the new view
    return this.createItemView(newViewDto);
  }

  async getItemsByView(
    viewId: number,
    additionalFilters?: FindItemsDto,
  ): Promise<ItemsResponseDto> {
    const view = await this.getItemViewById(viewId);

    // Build filters from view
    const viewFilters: FindItemsDto = {};

    for (const filter of view.filters) {
      const isArrayValue = Array.isArray(filter.value);

      switch (filter.field) {
        case 'item_parent':
          if (filter.operator === 'equals') {
            viewFilters.item_parent = filter.value;
          }
          break;
        case 'link_id':
          if (filter.operator === 'equals') {
            viewFilters.link_id = filter.value;
          }
          break;
        case 'category':
          if (filter.operator === 'equals') {
            viewFilters.category = filter.value;
          }
          break;
        case 'item_ID':
          if (filter.operator === 'equals') {
            viewFilters.item_ID = filter.value;
          }
          break;
        case 'tags':
          if (filter.operator === 'in' && isArrayValue) {
            viewFilters.tags = filter.value;
          }
          break;
      }
    }

    // Merge with additional filters
    const mergedFilters: FindItemsDto = {
      ...viewFilters,
      ...additionalFilters,
      sort_by:
        view.default_sort_field || additionalFilters?.sort_by || 'created_at',
      sort_order:
        view.default_sort_order || additionalFilters?.sort_order || 'DESC',
    };

    // Use existing findItems method
    return this.findItems(mergedFilters);
  }

  private mapItemViewToDto(view: any): ItemViewDto {
    return {
      id: view.id,
      name: view.name,
      description: view.description,
      filters:
        typeof view.filters === 'string'
          ? JSON.parse(view.filters)
          : view.filters,
      default_sort_field: view.default_sort_field,
      default_sort_order: view.default_sort_order,
      item_count: view.item_count || 0,
      created_at: view.created_at,
      updated_at: view.updated_at,
    };
  }

  // ===============================
  // CATEGORY AND TAG MANAGEMENT
  // ===============================

  async createCategory(name: string): Promise<{ id: number; name: string }> {
    try {
      const result = await this.dataSource.query(
        'INSERT INTO item_categories (name) VALUES (?)',
        [name],
      );
      return { id: result.insertId, name };
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        throw new BadRequestException(`Category "${name}" already exists`);
      }
      throw error;
    }
  }

  async getAllCategories(): Promise<
    { id: number; name: string; count: number }[]
  > {
    const query = `
      SELECT 
        ic.id,
        ic.name,
        COUNT(i.id) as count
      FROM item_categories ic
      LEFT JOIN items i ON i.category = ic.name
      GROUP BY ic.id, ic.name
      ORDER BY count DESC, ic.name ASC
    `;
    return this.dataSource.query(query);
  }

  async deleteCategory(name: string): Promise<void> {
    const result = await this.dataSource.query(
      'DELETE FROM item_categories WHERE name = ?',
      [name],
    );
    if (result.affectedRows === 0) {
      throw new NotFoundException(`Category "${name}" not found`);
    }
  }

  async createTags(
    tags: string[],
  ): Promise<{ created: string[]; existing: string[] }> {
    const created: string[] = [];
    const existing: string[] = [];

    for (const tag of tags) {
      try {
        await this.dataSource.query('INSERT INTO item_tags (name) VALUES (?)', [
          tag,
        ]);
        created.push(tag);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          existing.push(tag);
        } else {
          throw error;
        }
      }
    }

    return { created, existing };
  }

  async getAllTags(): Promise<{ id: number; name: string; count: number }[]> {
    const query = `
      SELECT 
        it.id,
        it.name,
        (
          SELECT COUNT(*)
          FROM items i
          WHERE JSON_CONTAINS(i.tags, JSON_QUOTE(it.name))
        ) as count
      FROM item_tags it
      ORDER BY count DESC, it.name ASC
    `;
    return this.dataSource.query(query);
  }

  async deleteTag(name: string): Promise<void> {
    const result = await this.dataSource.query(
      'DELETE FROM item_tags WHERE name = ?',
      [name],
    );
    if (result.affectedRows === 0) {
      throw new NotFoundException(`Tag "${name}" not found`);
    }
  }

  /**
   * Ensure category exists in item_categories table
   * Called when creating/updating an item with a category
   */
  private async ensureCategoryExists(category: string): Promise<void> {
    if (!category || !category.trim()) return;

    try {
      await this.dataSource.query(
        'INSERT IGNORE INTO item_categories (name) VALUES (?)',
        [category.trim()],
      );
    } catch (error) {
      // Ignore errors - category might already exist
      this.logger.warn(`Could not ensure category exists: ${category}`, error);
    }
  }

  /**
   * Ensure tags exist in item_tags table
   * Called when creating/updating an item with tags
   */
  private async ensureTagsExist(tags: string[]): Promise<void> {
    if (!Array.isArray(tags) || tags.length === 0) return;

    for (const tag of tags) {
      if (tag && tag.trim()) {
        try {
          await this.dataSource.query(
            'INSERT IGNORE INTO item_tags (name) VALUES (?)',
            [tag.trim()],
          );
        } catch (error) {
          // Ignore errors - tag might already exist
          this.logger.warn(`Could not ensure tag exists: ${tag}`, error);
        }
      }
    }
  }
}
