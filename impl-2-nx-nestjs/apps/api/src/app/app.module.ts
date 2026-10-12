import { Module } from '@nestjs/common';
import { HealthController } from '../health/health.controller';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { InvitationsModule } from '../invitations/invitations.module';
import { MailModule } from '../mail/mail.module';
import { OrgsModule } from '../orgs/orgs.module';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    AuditModule,
    MailModule,
    OrgsModule,
    InvitationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
