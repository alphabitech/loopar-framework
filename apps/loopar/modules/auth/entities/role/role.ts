
'use strict';

import {BaseDocument, loopar, deleteRecords, PermissionManager, assertRoleReach} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './role.def.ts';

const rowsOf = (v) => {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string' && loopar.utils.isJSON(v)) {
        const parsed = JSON.parse(v);
        return Array.isArray(parsed) ? parsed : [];
    }
    return [];
};

/** The entity's fields, read by TypeScript from its definition (role.def.ts). */
export default interface Role extends FieldsOf<typeof entityDefinition> {}

export default class Role extends BaseDocument {
    constructor(props){
        super(props);
    }

    /**
     * Included roles (Role Include rows): each one once, never the role
     * itself, and never a role that already includes this one (a cycle would
     * make both hold each other's grants for no reason anyone wrote down).
     */
    async beforeSave() {
        // "Administrator" is the superuser account, whose power comes from the
        // account itself, never from grants: a role by that name would give
        // nothing while reading as "full access" (and the grant ceiling would
        // let anyone hand it out, since it holds no grants to compare).
        if (String(this.name ?? '').trim().toLowerCase() === 'administrator') {
            loopar.throw('Role name "Administrator" is reserved for the Administrator account.');
        }
        // A role that gives more than the editor holds is out of their reach
        // (auth/grant-guard.ts); the includes are checked row by row there.
        if (!this.__IS_NEW__) await assertRoleReach(this.name);
        const rows = rowsOf(await this.includes);
        const seen = new Set();
        const graph = await PermissionManager.roleGraph();
        for (const row of rows) {
            const role = row?.role;
            if (!role) continue;
            if (role === this.name) loopar.throw(`Role "${this.name}" cannot include itself.`);
            if (seen.has(role)) loopar.throw(`Role "${role}" is included twice.`);
            seen.add(role);
            if (!graph.has(role)) loopar.throw(`Role "${role}" does not exist.`);
            if (PermissionManager.includePath(role, this.name, graph)) {
                loopar.throw(`Role "${role}" already includes "${this.name}": including it back would make a cycle.`);
            }
        }
    }

    /** Holders of this role, and of the roles that include it, are read again. */
    async afterSave() {
        await PermissionManager.roleChanged(this.name);
    }

    /**
     * System roles are seeded by installers; deleting one by hand would just
     * get it re-seeded. The exception is uninstalling the app that owns it.
     */
    async delete(...args) {
        const uninstallingOwner = this.app && loopar.installingApp === this.app;
        if (loopar.utils.trueValue(this.is_system_role) && !uninstallingOwner) {
            loopar.throw(`Role "${this.name}" is a system role and cannot be deleted. Disable it instead.`);
        }
        await assertRoleReach(this.name);
        // Its grants go with it: a role created later with the same name must
        // not inherit them. Through each Permission's model, so its hooks run
        // (PermissionManager drops its cache). Assigned users hold the delete
        // back (User Role → Role).
        return await loopar.db.withTransaction(async () => {
            await deleteRecords('Permission', { relation: 'Role', relation_name: this.name }, { sofDelete: args[0]?.sofDelete });
            return await super.delete(...args);
        }).finally(() => PermissionManager.roleChanged(this.name));
    }
}