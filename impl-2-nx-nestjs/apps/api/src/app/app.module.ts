import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { HealthController } from '../health/health.controller';
import { InvitationsModule } from '../invitations/invitations.module';
import { MailModule } from '../mail/mail.module';
import { OrgsModule } from '../orgs/orgs.module';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [
    PrismaModule,
    StorageModule,
    AuthModule,
    AuditModule,
    MailModule,
    OrgsModule,
    InvitationsModule,
    ExpensesModule,
    ApprovalsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
