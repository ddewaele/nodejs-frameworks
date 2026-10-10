import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import type { PrismaClient } from '@teamspend/infra-prisma';
import { PRISMA } from '../prisma/prisma.module';

@Controller()
export class HealthController {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Liveness: the process is up. No dependencies on purpose. */
  @Get('healthz')
  liveness() {
    return { status: 'ok' };
  }

  /** Readiness: can serve traffic, i.e. the database answers. */
  @Get('readyz')
  async readiness() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ status: 'unavailable', checks: { database: 'down' } });
    }
    return { status: 'ok', checks: { database: 'ok' } };
  }
}
