import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
export const portfolioDocuments = sqliteTable('portfolio_documents', {
  id: text('id').primaryKey(), payload: text('payload').notNull(),
  revision: integer('revision').notNull().default(0), updatedAt: text('updated_at').notNull(),
});
export const portfolioAdmins = sqliteTable('portfolio_admins', {
  id: text('id').primaryKey(), userId: text('user_id').notNull().unique(),
});
export const portfolioMedia = sqliteTable('portfolio_media', {
  id: text('id').primaryKey(), ownerId: text('owner_id').notNull(), name: text('name').notNull(),
  mime: text('mime').notNull(), size: integer('size').notNull(), createdAt: text('created_at').notNull(),
});
