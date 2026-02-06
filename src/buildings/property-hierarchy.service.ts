import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Model } from 'mongoose';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import { UpdateTableFieldDto } from './dto/change-field.dto';
import { AuditLogService } from 'src/audit-logs/audit-log.service';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';

interface TableConfig {
  primaryKey: string;
  booleanFields: string[];
  numericFields: string[];
  jsonFields: string[];
  logFunction?: (
    identifier: string,
    field: string,
    oldValue: any,
    newValue: any,
    source: string,
  ) => Promise<void>;
}

@Injectable()
export class PropertyHierarchyService {
  constructor(
    @InjectModel(User.name, 'listings')
    private readonly userModel: Model<UserDocument>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly auditLogService: AuditLogService,
  ) {}

  async getBuildings(): Promise<any[]> {
    const result = await this.dataSource.query(`
    SELECT 
      b.*,
      -- City details
      JSON_OBJECT(
        'city', c.city,
        'idcities', c.idcities,
        'country', c.country,
        'slack_channel', c.slack_channel,
        'slack_parcel_pending', c.slack_parcel_pending,
        'city_facts', c.city_facts,
        'state', c.state
        -- add other city fields you need
      ) AS city_details,
      -- Multiunits array
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'multiunit_id', mu.multiunit_id,
            'listing_name', mu.listing_name,
            'address', mu.address,
            'bedrooms', mu.bedrooms,
            'bathrooms', mu.bathrooms,
            'beds', mu.beds,
            'max_guests', mu.max_guests,
            'property_type', mu.property_type,
            'images', mu.images,
            'amenities', mu.amenities,
            -- Apartments inside this multiunit
            'apartments', (
              SELECT JSON_ARRAYAGG(
                JSON_OBJECT(
                  'unit_number', aa.unit_number,
                  'internal_name', aa.internal_name
                  -- add other apartment fields you need
                )
              )
              FROM apartment_attributes aa
              WHERE aa.multiunit_id = mu.multiunit_id
            )
          )
        )
        FROM multiunit_attributes mu
        WHERE mu.multi_building = b.building_name
          AND mu.multi_building IS NOT NULL
          AND mu.multi_show_admin_portal != 0
      ) AS multiunits
    FROM buildings b
    LEFT JOIN cities c ON b.city = c.city
  `);
    return result;
  }

  async getMultiunits(): Promise<any[]> {
    const result = await this.dataSource.query(`
    SELECT 
      mu.*,
      JSON_OBJECT(
        'city', c.city,
        'idcities', c.idcities,
        'country', c.country,
        'state', c.state
        -- add other city fields you need
      ) AS city_details,
      -- Building details
      JSON_OBJECT(
        'building_id', b.building_id,
        'building_name', b.building_name,
        'property_type', b.property_type,
        'city', b.city,
        'google_maps_url', b.google_maps_url,
        'building_address', b.building_address,
        'nickname', b.nickname
        -- add other building fields you need
      ) AS building_details,
      -- Apartments array
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'unit_number', aa.unit_number,
            'internal_name', aa.internal_name
            -- add other apartment fields you need
          )
        )
        FROM apartment_attributes aa
        WHERE aa.multiunit_id = mu.multiunit_id
      ) AS apartments
    FROM multiunit_attributes mu
    LEFT JOIN buildings b ON mu.multi_building = b.building_name
    LEFT JOIN cities c ON b.city = c.city
    WHERE mu.multi_show_admin_portal != 0
  `);

    return result;
  }

  async getApartments(): Promise<any[]> {
    const result = await this.dataSource.query(`
    SELECT 
      aa.*,
      -- City details
      JSON_OBJECT(
        'city', c.city,
        'idcities', c.idcities,
        'country', c.country,
        'state', c.state
        -- add other city fields you need
      ) AS city_details,
      -- Multiunit details
      JSON_OBJECT(
        'multiunit_id', mu.multiunit_id,
        'listing_name', mu.listing_name,
        'address', mu.address,
        'bedrooms', mu.bedrooms,
        'bathrooms', mu.bathrooms,
        'beds', mu.beds,
        'max_guests', mu.max_guests,
        'property_type', mu.property_type,
        'amenities', mu.amenities,
        'images', mu.images
      ) AS multiunit_details,
      -- Building details
      JSON_OBJECT(
        'building_id', b.building_id,
        'building_name', b.building_name,
        'property_type', b.property_type,
        'city', b.city,
        'google_maps_url', b.google_maps_url,
        'building_address', b.building_address,
        'nickname', b.nickname
        -- add other building fields you need
      ) AS building_details
    FROM apartment_attributes aa
    INNER JOIN multiunit_attributes mu ON aa.multiunit_id = mu.multiunit_id
      AND mu.multi_show_admin_portal != 0
    LEFT JOIN buildings b ON mu.multi_building = b.building_name
    LEFT JOIN cities c ON b.city = c.city
  `);

    return result;
  }

  async getCities(): Promise<any[]> {
    const result = await this.dataSource.query(`
    SELECT 
      c.*,
      JSON_ARRAYAGG(
        JSON_OBJECT(
          'building_id', b.building_id,
          'building_name', b.building_name,
          'property_type', b.property_type,
          'city', b.city,
          'google_maps_url', b.google_maps_url,
          'building_address', b.building_address,
          'nickname', b.nickname,

          -- Multiunits inside this building
          'multiunits', (
            SELECT JSON_ARRAYAGG(
              JSON_OBJECT(
                'multiunit_id', mu.multiunit_id,
                'listing_name', mu.listing_name,
                'address', mu.address,
                'bedrooms', mu.bedrooms,
                'bathrooms', mu.bathrooms,
                'beds', mu.beds,
                'max_guests', mu.max_guests,
                'property_type', mu.property_type,
                'images', mu.images,
                'amenities', mu.amenities,
                
                -- Apartments inside this multiunit
                'apartments', (
                  SELECT JSON_ARRAYAGG(
                    JSON_OBJECT(
                      'unit_number', aa.unit_number,
                      'internal_name', aa.internal_name,
                      'id', aa.id
                    )
                  )
                  FROM apartment_attributes aa
                  WHERE aa.multiunit_id = mu.multiunit_id
                )
              )
            )
            FROM multiunit_attributes mu
            WHERE mu.multi_building = b.building_name 
              AND mu.multi_building IS NOT NULL
              AND mu.multi_show_admin_portal != 0
          )
        )
      ) AS buildings
    FROM cities c
    LEFT JOIN buildings b ON b.city = c.city
    GROUP BY c.idcities, c.city, c.country, c.slack_channel, c.slack_parcel_pending, c.city_facts, c.state
  `);

    return result;
  }

  async getPropertyHierarchy(): Promise<any[]> {
    const result = await this.dataSource.query(`
      SELECT 
        c.idcities AS cities_id,
        c.city AS name,
        c.state AS state_abbreviation,
        COALESCE((
          SELECT COUNT(DISTINCT b.building_id)
          FROM buildings b
          WHERE b.city = c.city
        ), 0) AS number_of_buildings,
        COALESCE((
          SELECT COUNT(DISTINCT mu.multiunit_id)
          FROM multiunit_attributes mu
          INNER JOIN buildings b ON mu.multi_building = b.building_name
          WHERE b.city = c.city 
            AND mu.multi_building IS NOT NULL
            AND mu.multi_show_admin_portal != 0
        ), 0) AS number_of_multiunits,
        COALESCE((
          SELECT COUNT(DISTINCT aa.id)
          FROM apartment_attributes aa
          INNER JOIN multiunit_attributes mu ON aa.multiunit_id = mu.multiunit_id
          INNER JOIN buildings b ON mu.multi_building = b.building_name
          WHERE b.city = c.city 
            AND mu.multi_building IS NOT NULL
            AND mu.multi_show_admin_portal != 0
        ), 0) AS number_of_apartments,
        COALESCE((
          SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'building_id', b.building_id,
              'name', b.building_name,
              'nickname', b.nickname,
              'type', b.property_type,
              'address', b.building_address,
              'city', b.city,
              'google_maps_url', b.google_maps_url,
              'number_of_multiunits', COALESCE((
                SELECT COUNT(DISTINCT mu.multiunit_id)
                FROM multiunit_attributes mu
                WHERE mu.multi_building = b.building_name 
                  AND mu.multi_building IS NOT NULL
                  AND mu.multi_show_admin_portal != 0
              ), 0),
              'number_of_apartments', COALESCE((
                SELECT COUNT(DISTINCT aa.id)
                FROM apartment_attributes aa
                INNER JOIN multiunit_attributes mu ON aa.multiunit_id = mu.multiunit_id
                WHERE mu.multi_building = b.building_name 
                  AND mu.multi_building IS NOT NULL
                  AND mu.multi_show_admin_portal != 0
              ), 0),
              'multiunits', COALESCE((
                SELECT JSON_ARRAYAGG(
                  JSON_OBJECT(
                    'id', mu.multiunit_id,
                    'listing_name', mu.listing_name,
                    'type', mu.property_type,
                    'bedrooms', mu.bedrooms,
                    'bathrooms', mu.bathrooms,
                    'max_guests', mu.max_guests,
                    'number_of_apartments', COALESCE((
                      SELECT COUNT(DISTINCT aa.id)
                      FROM apartment_attributes aa
                      WHERE aa.multiunit_id = mu.multiunit_id
                    ), 0),
                    'apartments', COALESCE((
                      SELECT JSON_ARRAYAGG(
                        JSON_OBJECT(
                          'internal_name', aa.internal_name,
                          'unit_number', aa.unit_number
                        )
                      )
                      FROM apartment_attributes aa
                      WHERE aa.multiunit_id = mu.multiunit_id
                    ), JSON_ARRAY())
                  )
                )
                FROM multiunit_attributes mu
                WHERE mu.multi_building = b.building_name 
                  AND mu.multi_building IS NOT NULL
                  AND mu.multi_show_admin_portal != 0
              ), JSON_ARRAY())
            )
          )
          FROM buildings b
          WHERE b.city = c.city
        ), JSON_ARRAY()) AS buildings
      FROM cities c
      ORDER BY c.city
    `);

    // Post-process to handle NULL values from JSON_ARRAYAGG and ensure proper array structure
    return result.map((city) => {
      const buildings = Array.isArray(city.buildings) ? city.buildings : [];

      const processedBuildings = buildings.map((building: any) => {
        const multiunits = Array.isArray(building.multiunits)
          ? building.multiunits
          : [];

        const processedMultiunits = multiunits.map((multiunit: any) => {
          const apartments = Array.isArray(multiunit.apartments)
            ? multiunit.apartments
            : [];
          return {
            ...multiunit,
            apartments,
            number_of_apartments:
              Number(multiunit.number_of_apartments) || apartments.length,
          };
        });

        return {
          ...building,
          multiunits: processedMultiunits,
          number_of_multiunits:
            Number(building.number_of_multiunits) || processedMultiunits.length,
          number_of_apartments:
            Number(building.number_of_apartments) ||
            processedMultiunits.reduce(
              (sum: number, mu: any) =>
                sum + (Number(mu.number_of_apartments) || 0),
              0,
            ),
        };
      });

      return {
        cities_id: city.cities_id,
        name: city.name,
        state_abbreviation: city.state_abbreviation,
        number_of_buildings:
          Number(city.number_of_buildings) || processedBuildings.length,
        number_of_multiunits:
          Number(city.number_of_multiunits) ||
          processedBuildings.reduce(
            (sum: number, b: any) =>
              sum + (Number(b.number_of_multiunits) || 0),
            0,
          ),
        number_of_apartments:
          Number(city.number_of_apartments) ||
          processedBuildings.reduce(
            (sum: number, b: any) =>
              sum + (Number(b.number_of_apartments) || 0),
            0,
          ),
        buildings: processedBuildings,
      };
    });
  }

  async getCityById(cityId: number): Promise<any> {
    const result = await this.dataSource.query(
      `
    SELECT 
      c.*,
      JSON_ARRAYAGG(
        JSON_OBJECT(
          'building_id', b.building_id,
          'building_name', b.building_name,
          'property_type', b.property_type,
          'city', b.city,
          'google_maps_url', b.google_maps_url,
          'building_address', b.building_address,
          'nickname', b.nickname,

          -- Multiunits inside this building
          'multiunits', (
            SELECT JSON_ARRAYAGG(
              JSON_OBJECT(
                'multiunit_id', mu.multiunit_id,
                'listing_name', mu.listing_name,
                'address', mu.address,
                'bedrooms', mu.bedrooms,
                'bathrooms', mu.bathrooms,
                'beds', mu.beds,
                'max_guests', mu.max_guests,
                'property_type', mu.property_type,
                'images', mu.images,
                'amenities', mu.amenities,
                
                -- Apartments inside this multiunit
                'apartments', (
                  SELECT JSON_ARRAYAGG(
                    JSON_OBJECT(
                      'unit_number', aa.unit_number,
                      'internal_name', aa.internal_name,
                      'id', aa.id
                    )
                  )
                  FROM apartment_attributes aa
                  WHERE aa.multiunit_id = mu.multiunit_id
                )
              )
            )
            FROM multiunit_attributes mu
            WHERE mu.multi_building = b.building_name 
              AND mu.multi_building IS NOT NULL
              AND mu.multi_show_admin_portal != 0
          )
        )
      ) AS buildings
    FROM cities c
    LEFT JOIN buildings b ON b.city = c.city
    WHERE c.idcities = ?
    GROUP BY c.idcities, c.city, c.country, c.slack_channel, c.slack_parcel_pending, c.city_facts, c.state
    `,
      [cityId],
    );

    return result[0] || null;
  }

  async getBuildingById(buildingId: number): Promise<any> {
    const result = await this.dataSource.query(
      `
    SELECT 
      b.*,
      -- City details
      JSON_OBJECT(
        'city', c.city,
        'idcities', c.idcities,
        'country', c.country,
        'state', c.state
      ) AS city_details,
      -- Multiunits array
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'multiunit_id', mu.multiunit_id,
            'listing_name', mu.listing_name,
            'address', mu.address,
            'bedrooms', mu.bedrooms,
            'bathrooms', mu.bathrooms,
            'beds', mu.beds,
            'max_guests', mu.max_guests,
            'property_type', mu.property_type,
            'images', mu.images,
            'amenities', mu.amenities,
            -- Apartments inside this multiunit
            'apartments', (
              SELECT JSON_ARRAYAGG(
                JSON_OBJECT(
                  'unit_number', aa.unit_number,
                  'internal_name', aa.internal_name
                )
              )
              FROM apartment_attributes aa
              WHERE aa.multiunit_id = mu.multiunit_id
            )
          )
        )
        FROM multiunit_attributes mu
        WHERE mu.multi_building = b.building_name
          AND mu.multi_building IS NOT NULL
          AND mu.multi_show_admin_portal != 0
      ) AS multiunits
    FROM buildings b
    LEFT JOIN cities c ON b.city = c.city
    WHERE b.building_id = ?
  `,
      [buildingId],
    );

    return result[0] || null;
  }

  async getMultiunitById(multiunitId: number): Promise<any> {
    const result = await this.dataSource.query(
      `
    SELECT 
      mu.*,
      JSON_OBJECT(
        'city', c.city,
        'idcities', c.idcities,
        'country', c.country,
        'state', c.state
      ) AS city_details,
      -- Building details
      JSON_OBJECT(
        'building_id', b.building_id,
        'building_name', b.building_name,
        'property_type', b.property_type,
        'city', b.city,
        'google_maps_url', b.google_maps_url,
        'building_address', b.building_address,
        'nickname', b.nickname
      ) AS building_details,
      -- Apartments array
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'unit_number', aa.unit_number,
            'internal_name', aa.internal_name
          )
        )
        FROM apartment_attributes aa
        WHERE aa.multiunit_id = mu.multiunit_id
      ) AS apartments
    FROM multiunit_attributes mu
    LEFT JOIN buildings b ON mu.multi_building = b.building_name
    LEFT JOIN cities c ON b.city = c.city
    WHERE mu.multiunit_id = ?
      AND mu.multi_show_admin_portal != 0
  `,
      [multiunitId],
    );

    return result[0] || null;
  }

  async getApartmentById(apartmentId: number): Promise<any> {
    const result = await this.dataSource.query(
      `
    SELECT 
      aa.*,
      -- City details
      JSON_OBJECT(
        'city', c.city,
        'idcities', c.idcities,
        'country', c.country,
        'state', c.state
      ) AS city_details,
      -- Multiunit details
      JSON_OBJECT(
        'multiunit_id', mu.multiunit_id,
        'listing_name', mu.listing_name,
        'address', mu.address,
        'bedrooms', mu.bedrooms,
        'bathrooms', mu.bathrooms,
        'beds', mu.beds,
        'max_guests', mu.max_guests,
        'property_type', mu.property_type,
        'amenities', mu.amenities,
        'images', mu.images
      ) AS multiunit_details,
      -- Building details
      JSON_OBJECT(
        'building_id', b.building_id,
        'building_name', b.building_name,
        'property_type', b.property_type,
        'city', b.city,
        'google_maps_url', b.google_maps_url,
        'building_address', b.building_address,
        'nickname', b.nickname
      ) AS building_details
    FROM apartment_attributes aa
    INNER JOIN multiunit_attributes mu ON aa.multiunit_id = mu.multiunit_id
      AND mu.multi_show_admin_portal != 0
    LEFT JOIN buildings b ON mu.multi_building = b.building_name
    LEFT JOIN cities c ON b.city = c.city
    WHERE aa.id = ?
  `,
      [apartmentId],
    );

    return result[0] || null;
  }

  async updateTableField(
    dto: UpdateTableFieldDto,
    changedBy: string,
  ): Promise<{ success: boolean; updated: boolean }> {
    const { table, field, value, identifier } = dto;

    // Table configurations
    const tableConfigs: Record<string, TableConfig> = {
      buildings: {
        primaryKey: 'building_id',
        booleanFields: ['uses_key_cafe', 'building_show_admin_portal'],
        numericFields: ['building_id', 'longitude', 'latitude'],
        jsonFields: ['valid_parking_spots'],
      },
      multiunit_attributes: {
        primaryKey: 'multiunit_id',
        booleanFields: [
          'auto_open_future_dates',
          'multi_show_admin_portal',
          'uses_key_cafe',
          'dynamic_min_stay_regulation',
        ],
        numericFields: [
          'number_of_available_units',
          'unblock_future_months_start',
          'ru_location_id',
          'default_min_stay',
          'bedrooms',
          'bathrooms',
          'beds',
          'multi_show_admin_portal',
          'internal_cleaning_cost',
          'listed_cleaning_cost',
          'longitude',
          'latitude',
          'max_guests',
          'vrbo_site_id',
          'additional_guest_base',
          'city_weight',
          'airbnb_reviews',
          'booking_reviews',
          'vrbo_reviews',
          'expedia_reviews',
          'hyatus_reviews',
        ],
        jsonFields: ['images', 'amenities'],
      },
      cities: {
        primaryKey: 'idcities',
        booleanFields: ['city_show_admin_portal'],
        numericFields: ['idcities'],
        jsonFields: [],
      },
    };

    const config = tableConfigs[table];
    if (!config) {
      throw new BadRequestException(`Invalid table specified: ${table}`);
    }

    if (!identifier) {
      throw new BadRequestException(
        `Identifier (${config.primaryKey}) is required for table ${table}`,
      );
    }

    // Validate that field exists and is safe to update
    await this.validateField(table, field);

    // Process the value based on field type
    let processedValue = value;

    // Handle boolean conversion
    if (config.booleanFields.includes(field)) {
      processedValue =
        value === true || value === 'true' || value === 1 || value === '1'
          ? 1
          : 0;
    }

    // Handle numeric conversion
    if (config.numericFields.includes(field) && typeof value === 'string') {
      processedValue = value.includes('.')
        ? parseFloat(value)
        : parseInt(value);

      if (isNaN(processedValue)) {
        throw new BadRequestException(
          `Invalid numeric value for field ${field}: ${value}`,
        );
      }
    }

    // Handle JSON fields
    if (config.jsonFields.includes(field)) {
      if (typeof value === 'string') {
        try {
          processedValue = JSON.parse(value);
        } catch (error) {
          throw new BadRequestException(
            `Invalid JSON value for field ${field}: ${error.message}`,
          );
        }
      }
      // Convert object/array to JSON string for storage
      processedValue = JSON.stringify(processedValue);
    }

    // Get current value for logging
    const [currentData] = await this.dataSource.query(
      `SELECT ${field} FROM ${table} WHERE ${config.primaryKey} = ? LIMIT 1`,
      [identifier],
    );

    if (!currentData) {
      throw new BadRequestException(
        `No record found in ${table} with ${config.primaryKey}: ${identifier}`,
      );
    }

    const oldValue = currentData[field];

    // Check if value actually changed
    let valueChanged = false;
    if (config.jsonFields.includes(field)) {
      // For JSON fields, compare parsed values
      const oldParsed = oldValue ? JSON.parse(oldValue) : null;
      const newParsed = JSON.parse(processedValue);
      valueChanged = JSON.stringify(oldParsed) !== JSON.stringify(newParsed);
    } else {
      valueChanged = oldValue !== processedValue;
    }

    if (!valueChanged) {
      return { success: true, updated: false };
    }

    const query = `
    UPDATE ${table}
    SET ${field} = ?
    WHERE ${config.primaryKey} = ?
  `;

    await this.dataSource.query(query, [processedValue, identifier]);
    await this.auditLogService.recordChange({
      table_name: table,
      record_id: String(identifier),
      field_name: field,
      old_value:
        oldValue === null || oldValue === undefined ? null : String(oldValue),
      new_value:
        processedValue === null || processedValue === undefined
          ? null
          : String(processedValue),
      changed_by: changedBy ? String(changedBy) : null,
    });

    return { success: true, updated: true };
  }

  private async validateField(table: string, field: string): Promise<void> {
    const result = await this.dataSource.query(
      `SHOW COLUMNS FROM ${table} WHERE Field = ?`,
      [field],
    );

    if (result.length === 0) {
      throw new BadRequestException(
        `Field '${field}' does not exist in table '${table}'`,
      );
    }
  }

  // Channels CRUD operations
  async getAllChannels(): Promise<any[]> {
    const result = await this.dataSource.query(`
      SELECT * FROM channels
      ORDER BY priority ASC, channel_name ASC
    `);
    return result;
  }

  async getChannelById(id: number): Promise<any> {
    const result = await this.dataSource.query(
      `SELECT * FROM channels WHERE ID = ? LIMIT 1`,
      [id],
    );
    return result[0] || null;
  }

  async createChannel(dto: CreateChannelDto): Promise<any> {
    const {
      channel_name,
      review_url,
      creator_channel_map,
      email_channel_piece,
      email_channel_piece_2,
      special_call,
      priority,
      messaging_url_base,
      start_rating_max,
      guest_review_expiration,
      post_guest_review_min_sentiment,
    } = dto;

    const result = await this.dataSource.query(
      `
      INSERT INTO channels (
        channel_name,
        review_url,
        creator_channel_map,
        email_channel_piece,
        email_channel_piece_2,
        special_call,
        priority,
        messaging_url_base,
        start_rating_max,
        guest_review_expiration,
        post_guest_review_min_sentiment
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        channel_name || null,
        review_url || null,
        creator_channel_map || null,
        email_channel_piece || null,
        email_channel_piece_2 || null,
        special_call || null,
        priority !== undefined ? priority : 0, // Default to 0
        messaging_url_base || null,
        start_rating_max !== undefined ? start_rating_max : 5, // Default to 5, NOT NULL
        guest_review_expiration || null,
        post_guest_review_min_sentiment || null,
      ],
    );

    return {
      success: true,
      id: result.insertId,
      message: 'Channel created successfully',
    };
  }

  async updateChannel(id: number, dto: UpdateChannelDto): Promise<any> {
    // Check if channel exists
    const existing = await this.getChannelById(id);
    if (!existing) {
      throw new BadRequestException(`Channel with ID ${id} not found`);
    }

    // Build dynamic update query
    const fields: string[] = [];
    const values: any[] = [];

    Object.entries(dto).forEach(([key, value]) => {
      if (value !== undefined) {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    });

    if (fields.length === 0) {
      throw new BadRequestException('No fields to update');
    }

    values.push(id);

    const query = `
      UPDATE channels
      SET ${fields.join(', ')}
      WHERE ID = ?
    `;

    await this.dataSource.query(query, values);

    return {
      success: true,
      message: 'Channel updated successfully',
    };
  }

  async deleteChannel(id: number): Promise<any> {
    // Check if channel exists
    const existing = await this.getChannelById(id);
    if (!existing) {
      throw new BadRequestException(`Channel with ID ${id} not found`);
    }

    await this.dataSource.query(`DELETE FROM channels WHERE ID = ?`, [id]);

    return {
      success: true,
      message: 'Channel deleted successfully',
    };
  }
}
