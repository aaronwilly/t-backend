import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RecommendationThemesController } from './recommendation-themes.controller';
import { RecommendationThemesService } from './recommendation-themes.service';
import {
  RecommendationTheme,
  RecommendationThemeSchema,
} from './schemas/recommendation-theme.schema';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        {
          name: RecommendationTheme.name,
          schema: RecommendationThemeSchema,
        },
      ],
      'listings',
    ),
  ],
  controllers: [RecommendationThemesController],
  providers: [RecommendationThemesService],
  exports: [RecommendationThemesService],
})
export class RecommendationThemesModule {}
