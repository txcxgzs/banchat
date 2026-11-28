const fs = require('fs');
const path = require('path');
const express = require('express');
const {
  IMAGE_MODELS,
  startImageGeneration,
  getGeneratedDir,
  getStagingDir,
} = require('./imageService');

function removeImageFiles(images = []) {
  const dirs = [getGeneratedDir(), getStagingDir()];
  for (const img of images) {
    if (!img?.filename) continue;
    const base = path.basename(img.filename);
    for (const dir of dirs) {
      const target = path.join(dir, base);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
  }
}

function registerImageRoutes(app, { store, requireUser, asyncHandler }) {
  app.get(
    '/billing/images/models',
    asyncHandler(async (_req, res) => {
      const dbModels = typeof store.listImageModels === 'function'
        ? await store.listImageModels({ activeOnly: true })
        : [];
      const source = dbModels;
      const settings = typeof store.getSettings === 'function' ? await store.getSettings() : {};
      const premiumModels =
        settings.premiumModels && typeof settings.premiumModels === 'object' && !Array.isArray(settings.premiumModels)
          ? settings.premiumModels
          : {};
      res.json({
        models: source.map((m) => ({
          id: m.id,
          name: m.name,
          badge: m.badge,
          description: m.description,
          baseCredits: m.baseCredits,
        })),
        premiumModels,
      });
    }),
  );

  app.post(
    '/billing/images/generate',
    requireUser,
    asyncHandler(async (req, res) => {
      const task = await startImageGeneration(store, {
        userId: req.userId,
        prompt: req.body?.prompt,
        negativePrompt: req.body?.negativePrompt || '',
        modelId: req.body?.modelId || '',
        size: req.body?.size || '1024x1024',
        quality: req.body?.quality || 'standard',
        n: req.body?.n ?? 1,
        style: req.body?.style || '',
        referenceImage: req.body?.referenceImage || '',
        storagePreference: req.body?.storagePreference || 'auto',
      });
      res.status(202).json({ task });
    }),
  );

  app.get(
    '/billing/images/tasks/:taskId',
    requireUser,
    asyncHandler(async (req, res) => {
      const task = await store.findImageTask(req.params.taskId, req.userId);
      if (!task) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '任务不存在' });
      }
      res.json({ task });
    }),
  );

  app.get(
    '/billing/images/gallery',
    requireUser,
    asyncHandler(async (req, res) => {
      const limit = Math.min(Math.max(Number(req.query.limit || 24), 1), 60);
      const tasks = await store.listImageTasks(req.userId, limit);
      res.json({ tasks });
    }),
  );

  app.post(
    '/billing/images/:taskId/ack-local',
    requireUser,
    asyncHandler(async (req, res) => {
      const task = await store.findImageTask(req.params.taskId, req.userId);
      if (!task) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '任务不存在' });
      }
      removeImageFiles(task.images);
      await store.updateImageTask(req.params.taskId, {
        storageMode: 'local',
        totalBytes: 0,
        images: [],
        updatedAt: new Date(),
      });
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/billing/images/:taskId',
    requireUser,
    asyncHandler(async (req, res) => {
      const deleted = await store.deleteImageTask(req.params.taskId, req.userId);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '作品不存在' });
      }
      removeImageFiles(deleted.images);
      res.json({ ok: true });
    }),
  );

  app.use('/billing/images/file', express.static(getGeneratedDir(), { maxAge: '7d' }));
  app.use('/billing/images/staging', express.static(getStagingDir(), { maxAge: '10m' }));
}

module.exports = { registerImageRoutes };
