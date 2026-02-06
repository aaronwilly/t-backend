import { PartialType } from '@nestjs/swagger';
import { CreateRecommendationThemeDto } from './create-recommendation-theme.dto';

export class UpdateRecommendationThemeDto extends PartialType(
  CreateRecommendationThemeDto,
) {}
