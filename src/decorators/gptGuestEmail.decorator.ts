import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const GptGuestEmail = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const origin = request.headers['origin'];
    let email = request.user?.email;

    if (origin) {
      try {
        const originUrl = new URL(origin);
        const originHost = originUrl.hostname;
        if (originHost.endsWith('gptguest.com')) {
          email = 'michaelort@hyatus.com';
        }
      } catch (e) {
        // Invalid origin, ignore
      }
    }
    return email;
  },
);
