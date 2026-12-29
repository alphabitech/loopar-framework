'use strict';

/**
 * Actions authorized with the grant of another action (keys in lower case):
 *
 *   changeProtected   changing a protected field of a record needs `update`
 *                     on it (plus a fresh re-authentication, checked by the
 *                     action itself).
 *   board, calendar,  the data of a list view is the list seen another way:
 *   tree, map,        whoever may `list` an entity may read them, narrowed
 *   report            to the same records ('own' / 'portal' scope).
 *   geocode           looking up the address of a record's form reads no
 *                     record: whoever may `list` the entity may ask.
 *   formulaRefs       the fields of linked records the entity's formulas
 *                     read (what its list already shows): `list`.
 *   bulkUpdate,       a bulk action is its single action on each selected
 *   bulkTransition    record: the same grant, the same scope per record.
 *   history           a record's history (its changes and comments) is part
 *                     of reading it: whoever may `view` the record, narrowed
 *                     the same way ('own' / 'portal' scope).
 *   related           the related lists of a record's form (its sites, its
 *                     stations…) are part of reading it: `view`; each list
 *                     is narrowed by the user's `list` grant on its entity.
 *   fieldOptions      choices of a select taken from a record chosen in
 *                     another field (a station's stage among its process's
 *                     stages): `view`, plus `view` on that record's entity.
 *   resendInvitation, an account's invitation (User): whoever may edit the
 *   invitationLink    user may invite it again or hand over its link.
 *   sessions,         where a user is signed in, and signing them out (User):
 *   closeSessions     whoever may edit the user.
 *   browse            the File Manager explorer reads its library: `list`.
 *   checkNames        which of the files about to be uploaded already exist: `upload`.
 *   newFolder,        organizing the File Manager library (virtual folders,
 *   renameFolder,     moving files between them) is writing to it: `upload`;
 *   moveFiles         removing a folder: `delete`.
 *   deleteFolder
 *   leadTargets,      a contact message becoming an app's lead: knowing the
 *   convertToLead     apps that take leads is reading it (`view`); converting
 *                     it changes it (`update`). The app's leads.ts checks that
 *                     the user may create what it makes.
 *
 * An aliased action is never granted on its own, so it is not offered in the
 * permission manager.
 */
export const PERMISSION_ALIASES = Object.freeze({
  changeprotected: 'update',
  board: 'list',
  calendar: 'list',
  tree: 'list',
  map: 'list',
  geocode: 'list',
  formularefs: 'list',
  report: 'list',
  bulkupdate: 'update',
  bulktransition: 'transition',
  history: 'view',
  related: 'view',
  fieldoptions: 'view',
  browse: 'list',
  newfolder: 'upload',
  checknames: 'upload',
  renamefolder: 'upload',
  movefiles: 'upload',
  deletefolder: 'delete',
  leadtargets: 'view',
  converttolead: 'update',
  resendinvitation: 'update',
  invitationlink: 'update',
  changename: 'update',
  sessions: 'update',
  closesessions: 'update',
});

/** The action whose grant authorizes `action`. */
export const permissionActionOf = (action) => PERMISSION_ALIASES[String(action ?? '').toLowerCase()] || action;
