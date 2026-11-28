const mongoose = require('mongoose');
const {
  createMethods,
  createToolFavoriteMethods,
  createPostgresFavoriteBackend,
} = require('@librechat/data-schemas');
const {
  matchModelName,
  findMatchingPattern,
  isDeploymentSkillId,
  createMessageBudgetReader,
  createFavoriteRuntime,
  getPersistenceConfig,
  createChannelStorageConfigReader,
} = require('@librechat/api');
const getLogStores = require('~/cache/getLogStores');
const {
  applyDynamicChatPricing,
  archiveDeletedConversations,
} = require('~/server/services/BanchatBillingBridge');

const messageBudget = createMessageBudgetReader();
const channelStorageConfig = createChannelStorageConfigReader();

const favorites = createFavoriteRuntime(
  createToolFavoriteMethods(mongoose),
  process.env,
  createPostgresFavoriteBackend,
);

const methods = createMethods(mongoose, {
  toolFavorites: favorites.methods,
  matchModelName,
  findMatchingPattern,
  isExternalSkillId: isDeploymentSkillId,
  getCache: getLogStores,
  getChannelStorageConfig: channelStorageConfig.getConfig,
  getMCPAppMessageBudget: messageBudget.getBudget,
});

const seedDatabase = async () => {
  await methods.initializeRoles();
  await methods.seedDefaultRoles();
  await methods.ensureDefaultCategories();
  await methods.seedSystemGrants();
};

const originalSpendTokens = methods.spendTokens;
const originalSpendStructuredTokens = methods.spendStructuredTokens;
const originalDeleteConvos = methods.deleteConvos;

async function spendTokensWithBilling(txData, tokenUsage) {
  const priced = await applyDynamicChatPricing(methods, txData, tokenUsage).catch(() => null);
  if (priced?.handled) {
    return;
  }
  return originalSpendTokens(priced?.patchedTxData || txData, tokenUsage);
}

async function spendStructuredTokensWithBilling(txData, tokenUsage) {
  const priced = await applyDynamicChatPricing(methods, txData, tokenUsage).catch(() => null);
  if (priced?.handled) {
    return { prompt: undefined, completion: undefined };
  }
  return originalSpendStructuredTokens(priced?.patchedTxData || txData, tokenUsage);
}

async function deleteConvosWithRetention(user, filter, options = {}) {
  const userBeforeDelete = options?.beforeDelete;
  return originalDeleteConvos(user, filter, {
    ...options,
    beforeDelete: async (conversationIds) => {
      await archiveDeletedConversations(conversationIds, user);
      if (typeof userBeforeDelete === 'function') {
        await userBeforeDelete(conversationIds);
      }
    },
  });
}

module.exports = {
  ...methods,
  spendTokens: spendTokensWithBilling,
  spendStructuredTokens: spendStructuredTokensWithBilling,
  deleteConvos: deleteConvosWithRetention,
  initializeFavorites: (config) => favorites.initialize(getPersistenceConfig(config)),
  closeFavorites: favorites.close,
  initializeMessageBudget: messageBudget.initialize,
  initializeChannelStorageConfig: channelStorageConfig.initialize,
  seedDatabase,
};
