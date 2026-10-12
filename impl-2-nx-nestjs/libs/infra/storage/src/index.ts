import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Object storage behind the five calls the app needs. Anything that speaks the S3 API fits:
 * S3Proxy in local dev, S3 or R2 in production, Supabase Storage through its S3 endpoint.
 */
export interface StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function storageConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): StorageConfig {
  return {
    endpoint: env.S3_ENDPOINT ?? 'http://localhost:9125',
    region: env.S3_REGION ?? 'us-east-1',
    bucket: env.S3_BUCKET ?? 'teamspend-receipts',
    accessKeyId: env.S3_ACCESS_KEY_ID ?? 'teamspend',
    secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? 'teamspend-secret',
  };
}

export interface PresignedUpload {
  url: string;
  /** Headers the browser must send with the PUT, exactly as given. */
  headers: Record<string, string>;
}

export interface ObjectInfo {
  sizeBytes: number;
  contentType: string | undefined;
}

export interface Storage {
  /** Idempotent. Called at start-up and by the seed. */
  ensureBucket(): Promise<void>;
  /** A PUT URL that only accepts this content type and exactly this many bytes. */
  presignUpload(
    key: string,
    input: {
      contentType: string;
      sizeBytes: number;
      expiresInSeconds?: number;
    },
  ): Promise<PresignedUpload>;
  /** A short-lived GET URL that makes browsers download under `fileName`. */
  presignDownload(
    key: string,
    input: { fileName: string; expiresInSeconds?: number },
  ): Promise<string>;
  head(key: string): Promise<ObjectInfo | null>;
  /** The first `length` bytes, for magic-byte checks. */
  readHead(key: string, length: number): Promise<Uint8Array>;
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const isNotFound = (e: unknown): boolean => {
  const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === 'NotFound' ||
    err.name === 'NoSuchKey' ||
    err.$metadata?.httpStatusCode === 404
  );
};

export function createStorage(
  config: StorageConfig = storageConfigFromEnv(),
): Storage {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    // Newer SDKs add CRC32 checksum headers to every upload by default. A browser PUT to a presigned
    // URL cannot compute them, and most S3-compatible stores reject them. Only when required.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  const Bucket = config.bucket;

  return {
    async ensureBucket() {
      try {
        await client.send(new HeadBucketCommand({ Bucket }));
      } catch {
        await client.send(new CreateBucketCommand({ Bucket }));
      }
    },

    async presignUpload(
      key,
      { contentType, sizeBytes, expiresInSeconds = 300 },
    ) {
      const url = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: sizeBytes,
        }),
        {
          expiresIn: expiresInSeconds,
          signableHeaders: new Set(['content-type', 'content-length']),
        },
      );
      return { url, headers: { 'content-type': contentType } };
    },

    presignDownload(key, { fileName, expiresInSeconds = 60 }) {
      const safe = fileName.replace(/["\\\r\n]/g, '_');
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: `inline; filename="${safe}"`,
        }),
        { expiresIn: expiresInSeconds },
      );
    },

    async head(key) {
      try {
        const out = await client.send(
          new HeadObjectCommand({ Bucket, Key: key }),
        );
        return {
          sizeBytes: out.ContentLength ?? 0,
          contentType: out.ContentType,
        };
      } catch (e) {
        if (isNotFound(e)) return null;
        throw e;
      }
    },

    async readHead(key, length) {
      const out = await client.send(
        new GetObjectCommand({
          Bucket,
          Key: key,
          Range: `bytes=0-${length - 1}`,
        }),
      );
      return out.Body
        ? await out.Body.transformToByteArray()
        : new Uint8Array();
    },

    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },

    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
  };
}
