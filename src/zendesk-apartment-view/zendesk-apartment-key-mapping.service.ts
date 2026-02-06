import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  KeyMapping,
  KeyMappingDocument,
} from './schema/internal_key_mapping.schema';
import { Model } from 'mongoose';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';

@Injectable()
export class ZendeskApartmentKeyMappingService {
  private readonly BASE_URL = process.env.KEYCAFE_BASE_URL;
  private readonly EMAIL = process.env.KEYCAFE_EMAIL;
  private readonly TOKEN = process.env.KEYCAFE_TOKEN;
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectModel(KeyMapping.name, 'zendesk')
    private keyMappingModel: Model<KeyMappingDocument>,
    private readonly httpService: HttpService,
  ) {}

  private get authHeader(): string {
    const encoded = Buffer.from(`${this.EMAIL}/token:${this.TOKEN}`).toString(
      'base64',
    );
    return `Basic ${encoded}`;
  }

  private get headers() {
    return {
      Authorization: this.authHeader,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
  }
  async getAllMappings() {
    try {
      return await this.keyMappingModel.find().lean();
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch mappings');
    }
  }

  // Fetch all Keycafe keys by following pagination via Link header (50 per page)
  private async fetchAllKeycafeKeys(initialUrl?: string): Promise<any[]> {
    const keys: any[] = [];
    let url = initialUrl || `${this.BASE_URL}/key`;

    while (url) {
      const res = await lastValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      const pageKeys = Array.isArray(res.data) ? res.data : [];
      keys.push(...pageKeys);

      const linkHeader: string | undefined = (res.headers &&
        (res.headers['link'] || res.headers['Link'])) as any;
      if (!linkHeader) break;

      let nextUrl: string | null = null;
      for (const part of linkHeader.split(',')) {
        const match = part.trim().match(/<([^>]+)>;\s*rel="([^"]+)"/);
        if (match && match[2] === 'next') {
          nextUrl = match[1];
          break;
        }
      }
      if (!nextUrl) break;
      url = nextUrl;
    }
    return keys;
  }

  async createMapping(
    internal_name: string,
    keycafe_key: string,
    key_id: number,
  ) {
    try {
      const existing = await this.keyMappingModel.findOne({
        $or: [{ internal_name }, { keycafe_key }],
      });
      if (existing)
        throw new BadRequestException(
          'Mapping already exists for either key or internal name',
        );

      return await this.keyMappingModel.create({
        internal_name,
        keycafe_key,
        keycafe_key_id: key_id,
      });
    } catch (error) {
      throw new InternalServerErrorException('Failed to create mapping');
    }
  }

  async updateMapping(
    keyId: string,
    internal_name: string,
    keycafe_key: string,
    key_id: number,
  ) {
    try {
      const existing = await this.keyMappingModel.findById(keyId);
      if (!existing) throw new NotFoundException('Mapping not found');

      const conflict = await this.keyMappingModel.exists({
        $or: [{ internal_name }, { keycafe_key }],
        _id: { $ne: keyId },
      });

      if (conflict)
        throw new BadRequestException(
          'Another mapping already exists with provided data',
        );

      return await this.keyMappingModel.findByIdAndUpdate(
        keyId,
        { internal_name, keycafe_key, keycafe_key_id: key_id },
        { new: true },
      );
    } catch (error) {
      throw error instanceof BadRequestException ||
        error instanceof NotFoundException
        ? error
        : new InternalServerErrorException('Failed to update mapping');
    }
  }

  async deleteMapping(keyId: string) {
    try {
      const deleted = await this.keyMappingModel.findByIdAndDelete(keyId);
      if (!deleted) throw new NotFoundException('Mapping not found to delete');
      return deleted;
    } catch (error) {
      throw new InternalServerErrorException('Failed to delete mapping');
    }
  }

  async bulkDelete(ids: string[]) {
    try {
      await this.keyMappingModel.deleteMany({ _id: { $in: ids } });
      return;
    } catch (error) {
      throw new InternalServerErrorException('Failed to perform bulk deletion');
    }
  }

  async getAvailableInternalNames(): Promise<string[]> {
    try {
      const used = await this.keyMappingModel.find().distinct('internal_name');
      const rows = await this.dataSource.query(`
        SELECT
          aa.building,
          aa.internal_name,
          ma.listing_name
        FROM apartment_attributes aa
        INNER JOIN multiunit_attributes ma
          ON aa.multiunit_id = ma.multiunit_id
      `);
      const all = rows
        .filter((r: any) => !used.includes(r.internal_name))
        .map((r: any) => ({
          label: ` ${r.building} • ${r.listing_name || ''} • ${r.internal_name}`,
          value: r.internal_name,
        }));
      return all;
    } catch (error) {
      throw new InternalServerErrorException(
        'Failed to fetch available internal names',
      );
    }
  }

  async getAvailableKeycafeKeys(): Promise<{ id: number; name: string }[]> {
    try {
      const used = await this.keyMappingModel.find().distinct('keycafe_key');
      const allKeys = await this.fetchAllKeycafeKeys();

      // Map keys with ID and Name
      const allKeyObjects = allKeys.map((k: any) => ({
        id: k.id,
        name: k.name || k.serialNumber || 'Unnamed Key',
      }));

      // Filter out used ones by name
      return allKeyObjects.filter((key) => !used.includes(key.name));
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch available keys');
    }
  }

  async getAvailableMappingOptions() {
    try {
      const [internalNames, keycafeKeys] = await Promise.allSettled([
        this.getAvailableInternalNames(),
        this.getAvailableKeycafeKeys(),
      ]);

      return {
        internalNames:
          internalNames.status === 'fulfilled' ? internalNames.value : [],
        keycafeKeys:
          keycafeKeys.status === 'fulfilled' ? keycafeKeys.value : [],
      };
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch mapping options');
    }
  }

  async getKeys() {
    try {
      const allKeys = await this.fetchAllKeycafeKeys();

      // Get all existing key mappings from MongoDB
      const keyMappings = await this.keyMappingModel.find().lean();

      // Get building information for each internal_name from apartment_attributes
      const internalNames = keyMappings.map((mapping) => mapping.internal_name);
      let buildingInfo = [];

      if (internalNames.length > 0) {
        buildingInfo = await this.dataSource.query(
          `
          SELECT internal_name, building
          FROM apartment_attributes 
          WHERE internal_name IN (${internalNames.map(() => '?').join(',')})
        `,
          internalNames,
        );
      }

      // Create a map for building lookup
      const buildingMap = new Map();
      buildingInfo.forEach((info: any) => {
        buildingMap.set(info.internal_name, info.building);
      });

      // Create a map for key mapping lookup
      const keyMappingMap = new Map();
      keyMappings.forEach((mapping: any) => {
        const building = buildingMap.get(mapping.internal_name);
        keyMappingMap.set(mapping.keycafe_key_id.toString(), {
          building: building || null,
          internal_name: mapping.internal_name,
          keycafe_key: mapping.keycafe_key,
        });
      });

      // Enhance keys with building information
      const enhancedKeys = allKeys.map((key: any) => {
        const mappingInfo = keyMappingMap.get(key.id.toString());
        return {
          ...key,
          building: mappingInfo?.building || null,
          internal_name: mappingInfo?.internal_name || null,
          keycafe_key: mappingInfo?.keycafe_key || null,
        };
      });

      return enhancedKeys;
    } catch (error) {
      throw new InternalServerErrorException('Failed to fetch available keys');
    }
  }
}
