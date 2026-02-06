import { Injectable } from '@nestjs/common';
import { keys } from './configs/keys';

@Injectable()
export class AppService {
  getDynamicGreeting(): {
    status: string;
    message: string;
    uptime: number;
    environment: string;
  } {
    let message = 'Hello World!';
    const currentHour = new Date().getHours();
    if (currentHour < 12) {
      message = 'Good morning! Welcome to our application.';
    } else if (currentHour < 18) {
      message =
        'Good afternoon! Hope you’re having a productive day. Monday, May 26, 2025';
    } else {
      message = 'Good evening! Thanks for stopping by.';
    }
    return {
      status: 'ok',
      environment: keys.environment,
      message: message, // Uptime in seconds since the app started
      uptime: process.uptime(), // Uptime in seconds since the app started
    };
  }

  getHealthStatus(): { status: string; uptime: number } {
    return {
      status: 'ok',
      uptime: process.uptime(), // Uptime in seconds since the app started
    };
  }
}
