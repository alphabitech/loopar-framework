
import BaseDocument from "./core/document/base-document.ts";
import BaseStorage from "./core/document/base-storage.ts";
import {
  loopar,
  startCore,
  getOrCreateTenantInstance,
  getTenantInstance,
  evictTenantInstance,
} from "./core/loopar.ts";
import { tenantRegistry } from "./core/server/tenant-registry.ts";
import {
  StorageDriver,
  LocalDriver,
  CloudinaryDriver,
  S3Driver,
  PREVIEW_TRANSFORM,
} from "./core/global/storage/index.ts";
import { documentManage } from "./core/document/document-manage.ts";
import { fileManage } from "./core/file-manage.ts";
import fileManager from "./core/global/file-manager.ts";
import ContactFormBase from "./core/document/contact-form-base.ts";
import { namingSeriesError } from "./core/document/naming-series.ts";
import { invalidateWorkflows, workflowFor, applyTransition, backfillInitialState } from "./core/document/workflow.ts";
import { grantWorkflowRoles, revokeWorkflowRoles, restrictWorkflowRoles, shapeWorkflow } from "./core/document/workflow-roles.ts";
import BaseContactFormController from "./core/controller/base-contact-form-controller.ts";
import BaseController from "./core/controller/base-controller.ts";
import { readListSettings, writeListSettings } from "./core/document/list-settings.ts";
import { readDeskPins, writeDeskPins } from "./core/document/desk-pins.ts";
import { deskBadges } from "./core/document/desk-badges.ts";
import { listSavedViews, writeSavedView, deleteSavedView, scheduleSavedView, sendScheduledViews } from "./core/document/saved-views.ts";
import { importRecords } from "./core/document/list-import.ts";
import SingleController from "./core/controller/single-controller.ts";
import PageController from "./core/controller/page-controller.ts";
import ViewController from "./core/controller/view-controller.ts";
import ReportController from "./core/controller/report-controller.ts";
import FormController from "./core/controller/form-controller.ts";
import PrintFormatController from "./core/controller/print-format-controller.ts";
import DashboardController from "./core/controller/dashboard-controller.ts";
import { listAppDashboards, deskHomes, deskElementData } from "./core/document/dashboard.ts";
import { MODULE_SECTIONS, moduleSection, entityRelevance } from "./core/document/desk-destinations.ts";
import { chartData, getChart, sidebarDashboards } from "./core/document/dashboard-data.ts";
import { checkReport, reportResult, reportFields, readScope, childTables, parentsOf, linkTarget, optionValues } from "./core/document/report-data.ts";
import { listPrintFormats, getPrintFormat, getLetterhead, printSnapshot, snapshotHTML } from "./core/document/print-format.ts";
import { printKind, formatPrintValue } from "./core/global/print-value.ts";
import { getCompany, companyBrand, formatAddress, colorToHex } from "./core/global/company.ts";
import SystemController from "./apps/core/modules/system/controllers/system/system-controller.ts";
import CoreInstaller from "./apps/core/modules/system/forms/installer/installer.ts";
import * as Helpers from "./core/global/helper.ts";
import { trackingSalt, clientIp, ipHash, networkKey, networkHash, learnInternalNetwork, isInternalNetwork, operatorIpHashes, isControlPlaneTenant } from "./core/global/internal-networks.ts";
import { getRequest, getResponse, requestContext } from "./core/server/router/request-context.ts";
import {
  elementsNames,
  elementsDict,
  AIStructureSchema,
  COLUMN_FORMAT,
  COLUMN_FORMATS,
  resolveColumnFormat,
  resolveColumnFormatKey,
  registerColumnFormat,
} from "./core/global/element-definition.ts";
import { MetaComponents } from "./core/global/require-components.ts";
export {themes, showColors} from "./core/global/themes.ts";
export {generateThemeCSS, normalizeBrand, COMPANY_THEME} from "./core/global/theme-generator.ts";
export {
  portalIdentity,
  requirePortalIdentity,
  forgetPortalIdentity,
  portalProvider,
  portalCondition,
  portalFieldOf,
  isPortalRecord,
} from "./core/auth/portal-scope.ts";
export { SCOPE, normalizeScope } from "./core/auth/PermissionManager.ts";
export { sourceLockEnabled } from "./core/config/core-config.ts";
export { optimizeImage } from "./core/global/storage/image-optimize.ts";
export { deleteRecords, withoutReferenceChecks, connectedDocuments } from "./core/document/referential-integrity.ts";
export { renameRecord } from "./core/document/record-rename.ts";
export { withSystemGrants, grantActor, assertUserReach, assertRoleReach, userWithinReach, roleWithinReach } from "./core/auth/grant-guard.ts";
export { integrityMode, INTEGRITY } from "./core/global/integrity-mode.ts";
export { LIFECYCLE, isSubmittable, lifecycleStatus, withLifecycle, submitDocument, cancelDocument, amendDocument, copyDocument, versionName, syncLifecycleStatus } from "./core/document/document-lifecycle.ts";
export { syncForeignKeys, dropForeignKeys } from "./core/document/foreign-keys.ts";
export { userLimit, deskUserCount, assertUserLimit, tenantUserUsage, storageUsage, tenantStorageUsage } from "./core/auth/tenant-limits.ts";
export { deviceOf } from "./core/auth/sign-ins.ts";
export { sanitizeInput, trustedInput, isTrustedInput, policyMapOf, currentActor, lockStructure } from "./core/auth/field-access.ts";
export { WRITE_POLICY, writePolicyMap, filterInput } from "./core/global/field-policy.ts";
export { isVirtualField, isComputedField, virtualFields, virtualFormulaIssue, applyVirtualFormulas } from "./core/global/formula.ts";
export { formulaRefValues, formulaRefIssues } from "./core/document/formula-refs.ts";
export { markStepUp, hasFreshStepUp, clearStepUp, requireStepUp, stepUpLocked, registerStepUpFailure, markOauthProof, takeOauthProof, STEP_UP_REQUIRED_CODE } from "./core/auth/step-up.ts";
export { connectionFromInstallData } from "./core/global/install-connection.ts";
export { inferParentFilter, findFieldMeta, parseFilters } from "./core/document/parent-filter.ts";
export {
  __,
  interpolate,
  currentLanguage,
  normalizeLanguage,
  baseLanguage,
  languageName,
  languageOptions,
  parseLanguageList,
  LANGUAGE_NAMES,
  DEFAULT_LANGUAGE,
} from "./core/global/i18n.ts";
export {
  getMessages,
  availableLanguages,
  browserLanguage,
  withLanguage,
  siteLanguages,
  siteDefaultLanguage,
  requestLanguage,
  setLanguageCookie,
  invalidateTranslations,
  clientI18nPayload,
  LANGUAGE_COOKIE,
  translateRecord,
  translateRecords,
  contentLanguages,
  loadRegional,
  invalidateRegional,
  regionalFor,
  siteTimeZone,
  currentTimeZone,
} from "./core/server/i18n.ts";
export { wallToInstant, instantToWall, formatInZone, zoneName, serverTimeZone } from "./core/global/wall-time.ts";
export {
  formatNumber,
  formatCurrency,
  formatDate,
  formatTime,
  formatDateTime,
  countryName as localizedCountryName,
} from "./core/global/format.ts";
export {
  applyContentLayer,
  applyRecordLayer,
  contentTexts,
  translationLayer,
} from "./core/global/i18n-content.ts";
import { parseDocument } from './core/document/tools.ts';
import {
  pruneDocStructure,
  getNodeKey
} from './core/global/prune-doc-structure.ts';
import {PermissionManager} from './core/auth/PermissionManager.ts'
import {tenant} from './bin/tenant/tenant-builder.ts';
import { ActionScanner } from "./core/auth/ActionScanner.ts";
import { Op, opByDescription, isOpSymbol } from 'db-env';
import { debugCollector, DEBUG_LIMITS } from "./core/debug/collector.ts";
import { tenantLogs } from "./core/logging/debugger-logs.ts";
import { frameworkStatus } from "./core/debug/status.ts";
import { testRuns, listTestFiles, testsAllowed, TEST_SUITES } from "./core/debug/test-runner.ts";

import {
  DOC_STATUS,
  DOC_STATUS_LABEL,
  AUDIT_COLUMN_NAMES,
  AUDIT_COLUMN_SET,
  AUDIT_COLUMN_FAMILY,
  CREATED_BY_COLUMN,
  CHILD_POSITION_COLUMN,
  orderChildRows,
  CREATED_BY_LENGTH,
  VERSION_COLUMN,
  AMENDED_FROM_COLUMN,
  FRAMEWORK_OWNED_COLUMN_NAMES,
  FRAMEWORK_OWNED_COLUMN_SET,
  coerceDocStatus,
  isAuditableEntity,
  addAuditColumns,
  addPrimaryKey,
  storageMessage,
} from './core/global/audit.ts';

export { encodeValue, decodeValue, encodeValues, decodeValues, jsonObject } from './core/global/json-values.ts';

export {
  loopar,
  trackingSalt,
  clientIp,
  networkKey,
  networkHash,
  learnInternalNetwork,
  isInternalNetwork,
  operatorIpHashes,
  isControlPlaneTenant,
  ipHash,
  startCore,
  getOrCreateTenantInstance,
  getTenantInstance,
  evictTenantInstance,
  tenantRegistry,
  documentManage,
  BaseDocument,
  BaseStorage,
  ContactFormBase,
  namingSeriesError,
  invalidateWorkflows,
  workflowFor,
  applyTransition,
  backfillInitialState,
  grantWorkflowRoles, revokeWorkflowRoles,
  restrictWorkflowRoles,
  shapeWorkflow,
  BaseContactFormController,
  StorageDriver,
  LocalDriver,
  CloudinaryDriver,
  S3Driver,
  PREVIEW_TRANSFORM,
  BaseController,
  readListSettings,
  writeListSettings,
  readDeskPins,
  writeDeskPins,
  deskBadges,
  listSavedViews,
  writeSavedView,
  deleteSavedView,
  scheduleSavedView,
  sendScheduledViews,
  importRecords,
  SystemController,
  SingleController,
  PageController,
  ViewController,
  ReportController,
  FormController,
  PrintFormatController,
  DashboardController,
  listAppDashboards,
  deskElementData,
  deskHomes,
  MODULE_SECTIONS,
  moduleSection,
  entityRelevance,
  chartData,
  checkReport,
  reportResult,
  reportFields,
  readScope,
  childTables,
  parentsOf,
  linkTarget,
  optionValues,
  getChart,
  sidebarDashboards,
  listPrintFormats,
  getPrintFormat,
  getLetterhead,
  printSnapshot,
  snapshotHTML,
  printKind,
  formatPrintValue,
  getCompany,
  companyBrand,
  formatAddress,
  colorToHex,
  fileManage,
  fileManager,
  Helpers,
  elementsNames,
  elementsDict,
  MetaComponents,
  CoreInstaller,
  AIStructureSchema,
  parseDocument,
  COLUMN_FORMAT,
  COLUMN_FORMATS,
  resolveColumnFormat,
  resolveColumnFormatKey,
  registerColumnFormat,
  PermissionManager,
  tenant,
  ActionScanner,
  pruneDocStructure,
  getNodeKey,
  Op,
  opByDescription,
  isOpSymbol,
  DOC_STATUS,
  DOC_STATUS_LABEL,
  AUDIT_COLUMN_NAMES,
  AUDIT_COLUMN_SET,
  AUDIT_COLUMN_FAMILY,
  CREATED_BY_COLUMN,
  CHILD_POSITION_COLUMN,
  orderChildRows,
  CREATED_BY_LENGTH,
  VERSION_COLUMN,
  AMENDED_FROM_COLUMN,
  FRAMEWORK_OWNED_COLUMN_NAMES,
  FRAMEWORK_OWNED_COLUMN_SET,
  coerceDocStatus,
  isAuditableEntity,
  addAuditColumns,
  addPrimaryKey,
  storageMessage,
  getRequest,
  // Debugger (core/debug): collector, status snapshot, test runs.
  debugCollector,
  tenantLogs,
  DEBUG_LIMITS,
  frameworkStatus,
  testRuns,
  listTestFiles,
  testsAllowed,
  TEST_SUITES,
  // Run code as a tenant outside an HTTP request (tests, scripts):
  //   requestContext.run({ tenant: { name } }, fn)
  requestContext,
  getResponse
};