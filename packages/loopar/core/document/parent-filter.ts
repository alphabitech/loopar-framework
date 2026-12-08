'use strict';

import { loopar } from "../loopar.ts";
import * as pure from "../global/parent-filter.ts";

/** Cascades and directory filters bound to the tenant's refs (global/parent-filter.ts). */
const getRef = (name) => loopar.getRef(name);

export const parseFilters = pure.parseFilters;
export const inferParentFilter = (args) => pure.inferParentFilter(args, getRef);
export const findFieldMeta = (entity, name) => pure.findFieldMeta(entity, name, getRef);
