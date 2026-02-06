import {
  Controller,
  Post,
  Body,
  Headers,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { CustomHyatusService } from './custom-hyatus.service';
import { CreateCustomHyatusDto } from './dto/create-custom-hyatus.dto';
import {
  ApiOperation,
  ApiHeader,
  ApiBody,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { keys } from 'src/configs/keys';

@ApiTags('Custom Hiatus')
@Controller('custom-hyatus')
export class CustomHyatusController {
  constructor(private readonly customHyatusService: CustomHyatusService) {}

  @ApiOperation({
    summary: 'Create custom blocks for multi-unit',
    description:
      'Creates block reservations for all sub-units of a multi-unit property',
  })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing the API',
  })
  @ApiBody({
    type: CreateCustomHyatusDto,
    description: 'Block reservation details',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Blocks created successfully for all sub-units',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Failed to create blocks',
  })
  @Post('/create-blocks')
  async createBlocks(
    @Headers('x-auth-key') authKey: string,
    @Body() createCustomHyatusDto: CreateCustomHyatusDto,
  ) {
    // Validate auth key - replace with your actual key validation
    if (!authKey || authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.customHyatusService.createOrUpdateFutureBlock(
      createCustomHyatusDto,
    );
  }
}
