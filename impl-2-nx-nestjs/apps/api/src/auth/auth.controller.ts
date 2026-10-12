import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { SESSION_COOKIE, SESSION_TTL_MS } from '@teamspend/domain-identity';
import type { Request, Response } from 'express';
import { config } from '../config/config';
import { Public } from './auth.guard';
import { AuthService } from './auth.service';
import { clearCookie, readCookie, setCookie } from './cookies';

const FLOW_COOKIE = 'ts_oidc';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Get('google/login')
  async login(
    @Query('returnTo') returnTo: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const { url, flowCookie } = await this.auth.begin(returnTo);
    setCookie(res, FLOW_COOKIE, flowCookie, 600_000);
    res.redirect(url);
  }

  @Public()
  @Get('google/callback')
  async callback(
    @Query() query: { code?: string; state?: string; error?: string },
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.auth.complete(
      query,
      readCookie(req, FLOW_COOKIE),
    );
    clearCookie(res, FLOW_COOKIE);
    if ('failure' in result) {
      res.redirect(`${config.appBaseUrl}/?error=${result.failure}`);
      return;
    }
    setCookie(res, SESSION_COOKIE, result.sessionToken, SESSION_TTL_MS);
    res.redirect(`${config.appBaseUrl}${result.returnTo}`);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await this.auth.endSession(token);
    clearCookie(res, SESSION_COOKIE);
  }
}
