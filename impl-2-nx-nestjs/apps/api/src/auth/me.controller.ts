import { Controller, Get, Inject } from '@nestjs/common';
import type { PrismaClient } from '@teamspend/infra-prisma';
import { PRISMA } from '../prisma/prisma.module';
import { CurrentUser, type SessionUser } from './auth.guard';

@Controller('me')
export class MeController {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  @Get()
  async me(@CurrentUser() user: SessionUser) {
    const memberships = await this.prisma.membership.findMany({
      where: { userId: user.id, org: { deletedAt: null } },
      include: { org: true },
      orderBy: { org: { name: 'asc' } },
    });
    return {
      ...user,
      orgs: memberships.map((m) => ({
        id: m.orgId,
        slug: m.org.slug,
        name: m.org.name,
        role: m.role,
      })),
    };
  }
}
