import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getRoot() {
    return {
      name: 'TeleLink API',
      status: 'ok',
    };
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }
}
