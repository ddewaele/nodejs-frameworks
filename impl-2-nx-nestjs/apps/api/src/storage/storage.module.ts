import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnModuleInit,
} from '@nestjs/common';
import { createStorage, type Storage } from '@teamspend/infra-storage';

export const STORAGE = Symbol('STORAGE');

@Injectable()
class StorageBootstrap implements OnModuleInit {
  constructor(@Inject(STORAGE) private readonly storage: Storage) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.storage.ensureBucket();
    } catch (e) {
      // The API can serve everything except receipts without storage; do not refuse to start.
      new Logger('Storage').warn(
        `Object storage is not reachable: ${(e as Error).message}`,
      );
    }
  }
}

@Global()
@Module({
  providers: [
    { provide: STORAGE, useFactory: () => createStorage() },
    StorageBootstrap,
  ],
  exports: [STORAGE],
})
export class StorageModule {}
