import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { DataSource } from 'typeorm';
import {
  BuildingBoxMapping,
  BuildingBoxMappingDocument,
} from './schema/building-box-mapping.schema';
import {
  CreateBuildingBoxMappingDto,
  UpdateBuildingBoxMappingDto,
  AssignBoxToBuildingDto,
  BulkAssignBoxesDto,
} from './dto/building-box-mapping.dto';
import { ZendeskKeycafeService } from './zendesk-keycafe.service';

@Injectable()
export class BuildingBoxMappingService {
  constructor(
    @InjectModel(BuildingBoxMapping.name, 'zendesk')
    private buildingBoxMappingModel: Model<BuildingBoxMappingDocument>,
    private readonly keycafeService: ZendeskKeycafeService,
    private readonly dataSource: DataSource,
  ) {}

  async getAllAvailableBoxes() {
    try {
      // Get all bins from Keycafe API
      const allBins = await this.keycafeService.getAllBoxes();

      // Get all assigned box names from our mapping collection
      const assignedMappings = await this.buildingBoxMappingModel.find().lean();
      const assignedBoxNames = new Set(
        assignedMappings.map((mapping) => mapping.box_id),
      );

      // Group bins by box name and filter out assigned boxes
      const boxGroups = new Map();

      for (const bin of allBins) {
        const boxName = bin.binName || 'Unknown';
        const boxSerial = bin.binSerial || 'unknown';
        const boxId = `${boxName}-${boxSerial}`;

        // Skip if this box is already assigned
        if (assignedBoxNames.has(boxId)) {
          continue;
        }

        if (!boxGroups.has(boxId)) {
          boxGroups.set(boxId, {
            box_id: boxId,
            box_name: boxName,
            box_label: bin.binLabel?.split('-')[0] || boxName, // Get box label without bin number
            serial_number: boxSerial,
            bins: [],
            total_bins: 0,
            available_bins: 0,
          });
        }

        const boxGroup = boxGroups.get(boxId);
        boxGroup.bins.push({
          bin_id: bin.binId,
          bin_number: bin.binNumber,
          bin_label: bin.binLabel,
          is_full: bin.status === 'FULL',
        });
        boxGroup.total_bins++;
        if (bin.status !== 'FULL') {
          boxGroup.available_bins++;
        }
      }

      return Array.from(boxGroups.values());
    } catch (error) {
      throw new BadRequestException('Failed to fetch available boxes');
    }
  }

  async getAllBoxes() {
    try {
      // Get all bins from Keycafe API
      const allBins = await this.keycafeService.getAllBoxes();

      // Group bins by box name
      const boxGroups = new Map();

      for (const bin of allBins) {
        const boxName = bin.binName || 'Unknown';
        const boxSerial = bin.binSerial || 'unknown';
        const boxId = `${boxName}-${boxSerial}`;

        if (!boxGroups.has(boxId)) {
          boxGroups.set(boxId, {
            box_id: boxId,
            box_name: boxName,
            box_label: bin.binLabel?.split('-')[0] || boxName, // Get box label without bin number
            serial_number: boxSerial,
            bins: [],
            total_bins: 0,
            available_bins: 0,
          });
        }

        const boxGroup = boxGroups.get(boxId);
        boxGroup.bins.push({
          bin_id: bin.binId,
          bin_number: bin.binNumber,
          bin_label: bin.binLabel,
          is_full: bin.status === 'FULL',
        });
        boxGroup.total_bins++;
        if (bin.status !== 'FULL') {
          boxGroup.available_bins++;
        }
      }

      return Array.from(boxGroups.values());
    } catch (error) {
      throw new BadRequestException('Failed to fetch boxes');
    }
  }

  async createBuildingBoxMapping(dto: CreateBuildingBoxMappingDto) {
    // Check if the box is already assigned
    const existingMapping = await this.buildingBoxMappingModel
      .findOne({
        box_id: dto.box_id,
      })
      .lean();

    if (existingMapping) {
      throw new ConflictException(`Box already assigned: ${dto.box_id}`);
    }

    // Get box details from Keycafe API
    const allBoxes = await this.getAllBoxes();
    const boxDetails = allBoxes.find((box) => box.box_id === dto.box_id);

    if (!boxDetails) {
      throw new BadRequestException(`Box not found: ${dto.box_id}`);
    }

    const mapping = new this.buildingBoxMappingModel({
      building_name: dto.building_name,
      box_id: dto.box_id,
      box_name: boxDetails.box_name,
      box_label: boxDetails.box_label,
    });

    try {
      const savedMapping = await mapping.save();
      return {
        message: 'Building box mapping created successfully',
        mapping: savedMapping,
      };
    } catch (error) {
      if (error.code === 11000) {
        throw new ConflictException('Box is already assigned to a building');
      }
      throw new BadRequestException('Failed to create building box mapping');
    }
  }

  async assignBoxToBuilding(dto: AssignBoxToBuildingDto) {
    // Check if box is already assigned
    const existingMapping = await this.buildingBoxMappingModel.findOne({
      box_id: dto.box_id,
    });

    if (existingMapping) {
      throw new ConflictException(
        `Box ${dto.box_id} is already assigned to building: ${existingMapping.building_name}`,
      );
    }

    // Get box details
    const allBoxes = await this.getAllBoxes();
    const boxDetails = allBoxes.find((box) => box.box_id === dto.box_id);

    if (!boxDetails) {
      throw new BadRequestException(`Box not found: ${dto.box_id}`);
    }

    const mapping = new this.buildingBoxMappingModel({
      building_name: dto.building_name,
      box_id: dto.box_id,
      box_name: boxDetails.box_name,
      box_label: boxDetails.box_label,
    });

    try {
      const savedMapping = await mapping.save();
      return {
        message: 'Box assigned to building successfully',
        mapping: savedMapping,
      };
    } catch (error) {
      if (error.code === 11000) {
        throw new ConflictException('Box is already assigned to a building');
      }
      throw new BadRequestException('Failed to assign box to building');
    }
  }

  async bulkAssignBoxes(dto: BulkAssignBoxesDto) {
    // Check if any of the boxes are already assigned
    const existingMappings = await this.buildingBoxMappingModel
      .find({
        box_id: { $in: dto.box_ids },
      })
      .lean();

    if (existingMappings.length > 0) {
      const assignedBoxes = existingMappings.map((m) => m.box_id);
      throw new ConflictException(
        `Boxes already assigned: ${assignedBoxes.join(', ')}`,
      );
    }

    // Get box details from Keycafe API
    const allBoxes = await this.getAllBoxes();
    const boxDetailsMap = new Map(allBoxes.map((box) => [box.box_id, box]));

    // Create mappings for each box
    const mappings = [];
    for (const boxId of dto.box_ids) {
      const boxDetails = boxDetailsMap.get(boxId);
      if (!boxDetails) {
        throw new BadRequestException(`Box not found: ${boxId}`);
      }

      const mapping = new this.buildingBoxMappingModel({
        building_name: dto.building_name,
        box_id: boxId,
        box_name: boxDetails.box_name,
        box_label: boxDetails.box_label,
      });

      mappings.push(mapping);
    }

    try {
      const savedMappings =
        await this.buildingBoxMappingModel.insertMany(mappings);
      return {
        message: 'Building box mappings created successfully',
        mappings: savedMappings,
      };
    } catch (error) {
      if (error.code === 11000) {
        throw new ConflictException(
          'One or more boxes are already assigned to a building',
        );
      }
      throw new BadRequestException('Failed to create building box mappings');
    }
  }

  async getAllBuildingBoxMappings() {
    const mappings = await this.buildingBoxMappingModel.find().lean();

    // Group by building
    const groupedMappings = mappings.reduce((acc, mapping) => {
      if (!acc[mapping.building_name]) {
        acc[mapping.building_name] = [];
      }
      acc[mapping.building_name].push({
        id: mapping._id,
        box_id: mapping.box_id,
        box_name: mapping.box_name,
        box_label: mapping.box_label,
        created_at: (mapping as any).createdAt,
        updated_at: (mapping as any).updatedAt,
      });
      return acc;
    }, {});

    return groupedMappings;
  }

  async getBuildingBoxMappings(buildingName: string) {
    const mappings = await this.buildingBoxMappingModel
      .find({
        building_name: buildingName,
      })
      .lean();

    return mappings.map((mapping) => ({
      id: mapping._id,
      box_id: mapping.box_id,
      box_name: mapping.box_name,
      box_label: mapping.box_label,
      created_at: (mapping as any).createdAt,
      updated_at: (mapping as any).updatedAt,
    }));
  }

  async updateBuildingBoxMapping(id: string, dto: UpdateBuildingBoxMappingDto) {
    const mapping = await this.buildingBoxMappingModel.findById(id);
    if (!mapping) {
      throw new NotFoundException('Building box mapping not found');
    }

    Object.assign(mapping, dto);
    const updatedMapping = await mapping.save();

    return {
      message: 'Building box mapping updated successfully',
      mapping: updatedMapping,
    };
  }

  async deleteBuildingBoxMapping(id: string) {
    const mapping = await this.buildingBoxMappingModel.findByIdAndDelete(id);
    if (!mapping) {
      throw new NotFoundException('Building box mapping not found');
    }

    return {
      message: 'Building box mapping deleted successfully',
    };
  }

  async removeBoxFromBuilding(boxId: string) {
    const mapping = await this.buildingBoxMappingModel.findOneAndDelete({
      box_id: boxId,
    });

    if (!mapping) {
      throw new NotFoundException('Box mapping not found');
    }

    return {
      message: 'Box removed from building successfully',
    };
  }

  async getDistinctBuildings(): Promise<string[]> {
    const result = await this.dataSource.query(`
      SELECT DISTINCT building FROM apartment_attributes WHERE building IS NOT NULL
    `);
    return result.map((row) => row.building);
  }
}
