import { PLAN_PACKAGE_V1_LIMITS } from '../library/schemas';
import { MAX_BACKUP_FILE_BYTES } from '../../../shared/contracts';

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function isPlanPackageFileByteLengthAllowed(byteLength: number): boolean {
  return byteLength >= 0 && byteLength <= PLAN_PACKAGE_V1_LIMITS.maxFileBytes;
}

export function assertPlanPackageTextSize(text: string): void {
  if (
    text.length > PLAN_PACKAGE_V1_LIMITS.maxTextCharacters ||
    !isPlanPackageFileByteLengthAllowed(utf8ByteLength(text))
  ) {
    throw new Error('文件过大或内容异常');
  }
}

export function isFullBackupFileByteLengthAllowed(byteLength: number): boolean {
  return byteLength >= 0 && byteLength <= MAX_BACKUP_FILE_BYTES;
}

export function assertFullBackupTextSize(text: string): void {
  if (
    text.length > MAX_BACKUP_FILE_BYTES ||
    !isFullBackupFileByteLengthAllowed(utf8ByteLength(text))
  ) {
    throw new Error('文件过大或内容异常');
  }
}
