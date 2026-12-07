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
 *   resendInvitation, an account's invitation (User): whoever may edit the
 *   invitationLink    user may invite it again or hand over its link.
 *   browse            the File Manager explorer reads its library: `list`.
 *   checkNames        which of the files about to be uploaded already exist: `upload`.
 *   newFolder,        organizing the File Manager library (virtual folders,
 *   renameFolder,     moving files between them) is writing to it: `upload`;
 *   moveFiles         removing a folder: `delete`.
 *   deleteFolder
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
  browse: 'list',
  newfolder: 'upload',
  checknames: 'upload',
  renamefolder: 'upload',
  movefiles: 'upload',
  deletefolder: 'delete',
  resendinvitation: 'update',
  invitationlink: 'update',
  changename: 'update',
});

/** The action whose grant authorizes `action`. */
export const permissionActionOf = (action) => PERMISSION_ALIASES[String(action ?? '').toLowerCase()] || action;
