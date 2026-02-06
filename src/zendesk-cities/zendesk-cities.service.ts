import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateZendeskCityDto } from './dto/create-zendesk-city.dto';
import { UpdateZendeskCityDto } from './dto/update-zendesk-city.dto';
import { BreezewayService } from './breezeway.service';
import { MultiUnitTasksService } from './multi-unit-tasks.service';

@Injectable()
export class ZendeskCitiesService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private breezewayService: BreezewayService,
    private multiUnitTasksService: MultiUnitTasksService,
  ) {}

  async create(createZendeskCityDto: CreateZendeskCityDto): Promise<any> {
    const {
      city,
      slack_channel,
      slack_parcel_pending,
      abbreviation,
      country,
      city_facts,
      timezone,
      state,
      cleaner_instructions,
      cleaner_breezeaway_ids,
    } = createZendeskCityDto;

    const query = `
      INSERT INTO cities (city, slack_channel, slack_parcel_pending, abbreviation, country, city_facts, timezone, state, cleaner_instructions, cleaner_breezeaway_ids)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const result = await this.dataSource.query(query, [
      city,
      slack_channel,
      slack_parcel_pending,
      abbreviation,
      country,
      city_facts,
      timezone,
      state,
      cleaner_instructions,
      cleaner_breezeaway_ids,
    ]);

    return { idcities: result.insertId, ...createZendeskCityDto };
  }

  async findAll(expanded?: boolean): Promise<any[]> {
    // Performance timing logs
    const startTime = Date.now();
    console.log('🔍 [CITIES QUERY] Starting DB query...');

    let query = 'SELECT * FROM cities ORDER BY city';
    if (Boolean(expanded) == true) {
      query = `SELECT 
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
                            
                            -- add any other multiunit fields you want...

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
                )
            )
        ) AS buildings
    FROM cities c
    LEFT JOIN buildings b ON b.city = c.city
    GROUP BY c.city`;
    }
    const result = await this.dataSource.query(query);

    const endTime = Date.now();
    const duration = endTime - startTime;
    console.log(`✅ [CITIES QUERY] Completed in ${duration}ms`);
    console.log(`   - Cities found: ${result.length}`);

    return result;
  }

  async findOne(id: number): Promise<any> {
    const query = 'SELECT * FROM cities WHERE idcities = ?';
    const cities = await this.dataSource.query(query, [id]);

    if (cities.length === 0) {
      throw new NotFoundException(`City with ID ${id} not found`);
    }

    return cities[0];
  }

  async update(
    id: number,
    updateZendeskCityDto: UpdateZendeskCityDto,
  ): Promise<any> {
    // First check if city exists
    await this.findOne(id);

    const fields = [];
    const values = [];

    if (updateZendeskCityDto.city !== undefined) {
      fields.push('city = ?');
      values.push(updateZendeskCityDto.city);
    }
    if (updateZendeskCityDto.slack_channel !== undefined) {
      fields.push('slack_channel = ?');
      values.push(updateZendeskCityDto.slack_channel);
    }
    if (updateZendeskCityDto.slack_parcel_pending !== undefined) {
      fields.push('slack_parcel_pending = ?');
      values.push(updateZendeskCityDto.slack_parcel_pending);
    }
    if (updateZendeskCityDto.abbreviation !== undefined) {
      fields.push('abbreviation = ?');
      values.push(updateZendeskCityDto.abbreviation);
    }
    if (updateZendeskCityDto.country !== undefined) {
      fields.push('country = ?');
      values.push(updateZendeskCityDto.country);
    }
    if (updateZendeskCityDto.city_facts !== undefined) {
      fields.push('city_facts = ?');
      values.push(updateZendeskCityDto.city_facts);
    }
    if (updateZendeskCityDto.timezone !== undefined) {
      fields.push('timezone = ?');
      values.push(updateZendeskCityDto.timezone);
    }
    if (updateZendeskCityDto.state !== undefined) {
      fields.push('state = ?');
      values.push(updateZendeskCityDto.state);
    }
    if (updateZendeskCityDto.cleaner_instructions !== undefined) {
      fields.push('cleaner_instructions = ?');
      values.push(updateZendeskCityDto.cleaner_instructions);
    }
    if (updateZendeskCityDto.cleaner_breezeaway_ids !== undefined) {
      fields.push('cleaner_breezeaway_ids = ?');
      values.push(updateZendeskCityDto.cleaner_breezeaway_ids);
    }

    if (fields.length === 0) {
      return await this.findOne(id);
    }

    values.push(id);
    const query = `UPDATE cities SET ${fields.join(', ')} WHERE idcities = ?`;

    await this.dataSource.query(query, values);

    return await this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    // First check if city exists
    await this.findOne(id);

    const query = 'DELETE FROM cities WHERE idcities = ?';
    await this.dataSource.query(query, [id]);
  }

  async getCitiesWithBreezewayUsers(expanded?: boolean): Promise<{
    cities: any[];
    breezewayUsers: any[];
    breezewayCompanies: any[];
    breezewayProperties: any[];
  }> {
    try {
      // Get cities from database
      const cities = await this.findAll(expanded);

      // Get Breezeway data
      const [breezewayUsers, breezewayCompanies, breezewayProperties] =
        await Promise.all([
          this.breezewayService.getBreezewayUsers(),
          this.breezewayService.getBreezewayCompanies(),
          this.breezewayService.getBreezewayProperties(),
        ]);

      return {
        cities,
        breezewayUsers,
        breezewayCompanies,
        breezewayProperties,
      };
    } catch (error) {
      console.error('Error fetching cities with Breezeway data:', error);
      // Return cities even if Breezeway fails
      const cities = await this.findAll();
      return {
        cities,
        breezewayUsers: [],
        breezewayCompanies: [],
        breezewayProperties: [],
      };
    }
  }

  async getBreezewayUsersForCity(cityId: number): Promise<any[]> {
    try {
      const city = await this.findOne(cityId);
      if (!city.cleaner_breezeaway_ids) {
        return [];
      }

      const breezewayUserIds = city.cleaner_breezeaway_ids
        .split(',')
        .map((id) => id.trim());
      const allBreezewayUsers = await this.breezewayService.getBreezewayUsers();

      // Filter users that match the IDs in the city
      return allBreezewayUsers.filter((user) =>
        breezewayUserIds.includes(user.id.toString()),
      );
    } catch (error) {
      console.error('Error fetching Breezeway users for city:', error);
      return [];
    }
  }

  async getBreezewayTasksByPropertyId(
    propertyId: string,
    start: string,
    end: string,
    department: string = 'all',
  ): Promise<any[]> {
    try {
      return await this.breezewayService.getBreezewayTasksByPropertyId(
        propertyId,
        start,
        end,
        department,
      );
    } catch (error) {
      console.error('Error fetching Breezeway tasks by property ID:', error);
      return [];
    }
  }

  /**
   * Example method demonstrating how to use the MultiUnitTasksService
   * This method gets departure clean tasks for a specific multi-unit
   */
  async getDepartureCleanTasksExample(
    multiUnitId: string,
    startDate: string,
    endDate: string,
  ): Promise<any> {
    try {
      // Get sub-units for the multi-unit
      const subUnits =
        await this.multiUnitTasksService.getSubUnitsForMultiUnit(multiUnitId);

      if (subUnits.length === 0) {
        console.log(`No sub-units found for multi-unit: ${multiUnitId}`);
        return [];
      }

      // Get departure clean tasks for the multi-unit
      const tasks =
        await this.multiUnitTasksService.getDepartureCleanTasksForMultiUnit(
          multiUnitId,
          startDate,
          endDate,
        );

      return {
        multiUnitId,
        subUnits,
        tasks,
        taskCount: tasks.length,
      };
    } catch (error) {
      console.error('Error in departure clean tasks example:', error);
      throw error;
    }
  }
}
