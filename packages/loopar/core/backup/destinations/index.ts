'use strict';

import { S3Destination } from './s3.ts';
import { SftpDestination } from './sftp.ts';
import { WebdavDestination } from './webdav.ts';
import { GdriveDestination } from './gdrive.ts';
import type { BackupDestination, DestinationClass } from './destination.ts';
import type { BackupSettings } from '../settings.ts';

export type { BackupDestination, RemoteBackup } from './destination.ts';

export const DESTINATIONS: Readonly<Record<string, { label: string; Class: DestinationClass }>> = Object.freeze({
  s3: { label: 'S3-compatible (AWS, R2, B2, Spaces, MinIO, GCS)', Class: S3Destination },
  sftp: { label: 'SFTP', Class: SftpDestination },
  webdav: { label: 'WebDAV (Nextcloud, ownCloud, NAS…)', Class: WebdavDestination },
  gdrive: { label: 'Google Drive', Class: GdriveDestination },
});

/**
 * The remote destination of a tenant's settings, or null when backups stay
 * local only. Every destination implements:
 *   upload(localFile, tenant, file) · download(tenant, file, localFile)
 *   remove(tenant, file) · list(tenant) → [{ file, size, modifiedAt }]
 */
export function makeDestination(settings: Partial<BackupSettings> | null | undefined): BackupDestination | null {
  const key = String(settings?.destination || 'local').toLowerCase();
  if (key === 'local' || key === 'none' || !key) return null;
  const d = DESTINATIONS[key];
  if (!d) throw new Error(`Unknown backup destination "${key}".`);
  return new d.Class(settings as BackupSettings);

}

export { gdriveAuthUrl, gdriveExchangeCode } from './gdrive.ts';
export { signV4 } from './s3.ts';
