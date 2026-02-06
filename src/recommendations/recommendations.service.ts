import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
// no config import needed for hardcoded upstream URL
import { S3UploadService } from '../tasks/services/s3-upload.service';

@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger(RecommendationsService.name);

  constructor(
    private readonly http: HttpService,
    private readonly s3UploadService: S3UploadService,
  ) {}

  async generate(payload: any) {
    const upstreamUrl = 'https://fast.gptpricing.com/recommendations/generate';
    if (!upstreamUrl) {
      throw new Error('URL is not configured');
    }

    const safePayload = {
      ...payload,
      reservation_id:
        payload?.reservation_id !== undefined &&
        payload?.reservation_id !== null
          ? String(payload.reservation_id)
          : undefined,
    };

    const { data } = await firstValueFrom(
      this.http.post(upstreamUrl, safePayload, { timeout: 300000 }),
    );

    const reservationId: string = String(
      safePayload.reservation_id ??
        data?.reservation_id ??
        payload?.reservation_id ??
        `rec_${Date.now()}`,
    );

    const updated = { ...data };
    if (Array.isArray(data.recommendations)) {
      updated.recommendations = await Promise.all(
        data.recommendations.map(async (rec: any, index: number) => {
          const imageKey = this.getImageUrlKey(rec);
          const imageUrl: string | null = imageKey ? rec[imageKey] : null;
          if (!imageUrl) return rec;

          try {
            const ext = this.getImageExtensionFromUrl(imageUrl) || 'jpg';
            const baseName =
              this.getFileNameFromUrl(imageUrl) ||
              `${index}_${this.slugify(rec.name || 'image')}.${ext}`;
            const fileName = baseName.toLowerCase();

            const response = await firstValueFrom(
              this.http.get(imageUrl, {
                responseType: 'arraybuffer',
                timeout: 120000,
              }),
            );
            const buffer = Buffer.from(response.data);

            // Upload to S3 (no local fallback)
            try {
              // Derive a simple, allowed MIME type from file extension
              const mime =
                ext === 'png'
                  ? 'image/png'
                  : ext === 'webp'
                    ? 'image/webp'
                    : ext === 'gif'
                      ? 'image/gif'
                      : 'image/jpeg';
              const multerFile = {
                originalname: fileName,
                buffer,
                mimetype: mime,
                size: buffer.length,
              } as unknown as Express.Multer.File;

              const uploaded = await this.s3UploadService.uploadFile(
                multerFile,
                'recommendations',
                'reservation',
                reservationId,
              );
              return { ...rec, [imageKey]: uploaded.url };
            } catch (s3Err) {
              this.logger.warn(
                `S3 upload failed for '${rec.name}': ${s3Err?.message || s3Err}`,
              );
              // Do not store locally; keep the original URL
              return rec;
            }
          } catch (err) {
            this.logger.warn(
              `Failed to download image for recommendation '${rec.name}': ${err?.message || err}`,
            );
            return rec;
          }
        }),
      );
    }

    return updated;
  }

  private slugify(input: string): string {
    return input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '')
      .substring(0, 64);
  }

  private getImageExtensionFromUrl(url: string): string | null {
    const queryless = url.split('?')[0];
    const match = queryless.match(/\.(png|jpg|jpeg|webp|gif)$/i);
    if (match) return match[1].toLowerCase();
    return null;
  }

  private getFileNameFromUrl(url: string): string | null {
    try {
      const withoutQuery = url.split('?')[0];
      const parts = withoutQuery.split('/');
      const last = parts[parts.length - 1];
      if (!last) return null;
      return last;
    } catch {
      return null;
    }
  }

  private getImageUrlKey(rec: any): string | null {
    const candidates = ['image_url', 'imageUrl', 'image'];
    for (const key of candidates) {
      if (rec && typeof rec === 'object' && rec[key]) return key;
    }
    return null;
  }
}
