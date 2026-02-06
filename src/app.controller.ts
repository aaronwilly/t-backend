import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello() {
    return this.appService.getDynamicGreeting();
  }

  @Get('health')
  getHealth(): { status: string; uptime: number } {
    return this.appService.getHealthStatus();
  }
}
