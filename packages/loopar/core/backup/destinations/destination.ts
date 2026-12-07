/**
 * What every backup destination implements (types only: erased at runtime).
 * A destination is built from the tenant's Backup Settings by makeDestination().
 */
import type { BackupSettings } from '../settings.ts';

/** A backup archive stored in a destination. */
export interface RemoteBackup {
  file: string;
  size: number;
  modifiedAt: string | null;
}

export interface BackupDestination {
  readonly name: string;
  upload(localFile: string, tenant: string, file: string): Promise<void>;
  download(tenant: string, file: string, localFile: string): Promise<void>;
  remove(tenant: string, file: string): Promise<void>;
  list(tenant: string): Promise<RemoteBackup[]>;
}

export type DestinationClass = new (settings: BackupSettings) => BackupDestination;
