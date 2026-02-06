import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class ApiKeyOrJwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // Check for x-api-key header first
    const apiKey = request.headers['x-api-key'];
    if (apiKey) {
      const expectedApiKey = process.env.QUOTE_API_KEY;

      if (!expectedApiKey) {
        throw new UnauthorizedException(
          'API key authentication is not configured',
        );
      }

      if (apiKey === expectedApiKey) {
        // Valid API key, allow access
        return true;
      } else {
        throw new UnauthorizedException('Invalid API key');
      }
    }

    // If no API key, check for Bearer token
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      throw new UnauthorizedException(
        'No authentication credentials provided (x-api-key or Bearer token required)',
      );
    }

    if (!authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Invalid authorization header format');
    }

    const token = authHeader.substring(7);

    try {
      const decoded = this.jwtService.verify(token, {
        secret: process.env.JWT_SECRET || 'your-secret-key',
      });

      // Attach decoded user to request for downstream use
      request.user = decoded;
      return true;
    } catch (error) {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
