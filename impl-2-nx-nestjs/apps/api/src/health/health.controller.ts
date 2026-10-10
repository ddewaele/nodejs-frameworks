import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import { pingDatabase, type PrismaClient } from '@teamspend/infra-prisma';
import { Public } from '../auth/auth.guard';
import { PRISMA } from '../prisma/prisma.module';

@Controller()
export class HealthController {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Liveness: the process is up. No dependencies on purpose. */
  @Public()
  @Get('healthz')
  liveness() {
    return { status: 'ok' };
  }

  /** Readiness: can serve traffic, i.e. the database answers. */
  @Public()
  @Get('readyz')
  async readiness() {
    try {
      await pingDatabase(this.prisma);
    } catch {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        checks: { database: 'down' },
      });
    }
    return { status: 'ok', checks: { database: 'ok' } };
  }
}
