import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  role: text('role').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const segments = pgTable('segments', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  visible: integer('visible').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const revisionTabs = pgTable('revision_tabs', {
  id: serial('id').primaryKey(),
  revisionNumber: integer('revision_number').notNull().unique(),
  label: text('label').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  visible: integer('visible').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const models = pgTable('models', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  segmentSlug: text('segment_slug').notNull(),
  imageUrl: text('image_url').notNull().default(''),
  modelo3dUrl: text('modelo_3d_url').notNull().default(''),
  imagens360: text('imagens_360').notNull().default('[]'),
  hidden: integer('hidden').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  laborPrice: doublePrecision('labor_price'),
  oilLiters: doublePrecision('oil_liters'),
  oilSaleMode: text('oil_sale_mode').notNull().default('exact'),
  freeFirstTwoLabor: integer('free_first_two_labor').notNull().default(1),
});

export const parts = pgTable('parts', {
  code: text('code').primaryKey(),
  description: text('description').notNull(),
  unit: text('unit').notNull().default('UN'),
  defaultQty: doublePrecision('default_qty').notNull().default(1),
  price: doublePrecision('price').notNull().default(0),
  mode: text('mode').notNull().default('auto'),
  isOptional: integer('is_optional').notNull().default(0),
  descricaoRecomendacao: text('descricao_recomendacao').notNull().default(''),
  microworkPrice: doublePrecision('microwork_price'),
  manualFallbackPrice: doublePrecision('manual_fallback_price'),
  manualFallbackUpdatedAt: text('manual_fallback_updated_at'),
  syncStatus: text('sync_status').notNull().default('Manual'),
  updatedAt: text('updated_at').notNull(),
});

export const partPrices = pgTable('part_prices', {
  id: serial('id').primaryKey(),
  partCode: text('part_code').notNull(),
  price: doublePrecision('price').notNull(),
  updatedAt: text('updated_at').notNull(),
  source: text('source').notNull().default('seed'),
});

export const revisionParts = pgTable('revision_parts', {
  id: serial('id').primaryKey(),
  modelId: integer('model_id')
    .notNull()
    .references(() => models.id, { onDelete: 'cascade' }),
  revisionNumber: integer('revision_number').notNull(),
  partCode: text('part_code')
    .notNull()
    .references(() => parts.code, { onDelete: 'cascade' }),
  quantity: doublePrecision('quantity').notNull().default(1),
});

export const revisionTmo = pgTable(
  'revision_tmo',
  {
    id: serial('id').primaryKey(),
    modelId: integer('model_id')
      .notNull()
      .references(() => models.id, { onDelete: 'cascade' }),
    revisionNumber: integer('revision_number').notNull(),
    tmoHours: doublePrecision('tmo_hours').notNull(),
  },
  (table) => [uniqueIndex('revision_tmo_model_rev_uidx').on(table.modelId, table.revisionNumber)]
);

export const faqs = pgTable('faqs', {
  id: serial('id').primaryKey(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const integrations = pgTable('integrations', {
  key: text('key').primaryKey(),
  name: text('name').notNull(),
  configJson: text('config_json').notNull(),
  secretValue: text('secret_value').notNull().default(''),
  active: integer('active').notNull().default(1),
  updatedAt: text('updated_at').notNull(),
});

export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull().default('admin'),
  createdAt: text('created_at').notNull(),
});

export const uploadedFiles = pgTable('uploaded_files', {
  filename: text('filename').primaryKey(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: text('created_at').notNull(),
});

export const analyticsEvents = pgTable('analytics_events', {
  id: serial('id').primaryKey(),
  sessionId: text('session_id').notNull().default(''),
  eventType: text('event_type').notNull(),
  modelId: integer('model_id'),
  modelName: text('model_name').notNull().default(''),
  revisionNumber: integer('revision_number'),
  channel: text('channel').notNull().default('Acesso Direto'),
  utmSource: text('utm_source').notNull().default(''),
  utmMedium: text('utm_medium').notNull().default(''),
  utmCampaign: text('utm_campaign').notNull().default(''),
  utmContent: text('utm_content').notNull().default(''),
  referrerHost: text('referrer_host').notNull().default(''),
  pagePath: text('page_path').notNull().default('/'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const modelsRelations = relations(models, ({ many }) => ({
  revisionParts: many(revisionParts),
  revisionTmo: many(revisionTmo),
}));

export const partsRelations = relations(parts, ({ many }) => ({
  revisionParts: many(revisionParts),
}));

export const revisionPartsRelations = relations(revisionParts, ({ one }) => ({
  model: one(models, {
    fields: [revisionParts.modelId],
    references: [models.id],
  }),
  part: one(parts, {
    fields: [revisionParts.partCode],
    references: [parts.code],
  }),
}));

export const revisionTmoRelations = relations(revisionTmo, ({ one }) => ({
  model: one(models, {
    fields: [revisionTmo.modelId],
    references: [models.id],
  }),
}));

export const consultants = pgTable('consultants', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  role: text('role').notNull().default('consultant'),
  passwordHash: text('password_hash').notNull(),
  active: integer('active').notNull().default(1),
  sessionVersion: integer('session_version').notNull().default(1),
  mustChangePassword: integer('must_change_password').notNull().default(0),
  lastLoginAt: text('last_login_at').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const insurers = pgTable('insurers', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  entityType: text('entity_type').notNull().default('Seguradora'),
  phone: text('phone').notNull().default(''),
  notes: text('notes').notNull().default(''),
  active: integer('active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const insurerOrders = pgTable('insurer_orders', {
  id: text('id').primaryKey(),
  osNumber: text('os_number').notNull(),
  plate: text('plate').notNull(),
  bikeModel: text('bike_model').notNull().default(''),
  customerName: text('customer_name').notNull(),
  whatsapp: text('whatsapp').notNull().default(''),
  insurerName: text('insurer_name').notNull(),
  insurerType: text('insurer_type').notNull().default('Seguradora'),
  consultantUsername: text('consultant_username').notNull(),
  consultantName: text('consultant_name').notNull(),
  status: text('status').notNull().default('Em Aberto'),
  vistoriaStatus: text('vistoria_status').notNull().default('Não necessária'),
  notes: text('notes').notNull().default(''),
  checklistJson: text('checklist_json').notNull().default('{}'),
  openedAt: text('opened_at').notNull().default(''),
  closedAt: text('closed_at').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  updatedBy: text('updated_by').notNull().default(''),
});

