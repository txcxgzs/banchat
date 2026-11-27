const fs = require('fs');
const path = require('path');
const express = require('express');
const {
  IMAGE_MODELS,
  startImageGeneration,
  getGeneratedDir,
} = require('./imageService');

function registerImageRoutes(app, { store, requireUser, asyncHandler }) {
  app.get(
    '/billing/images/models',
    asyncHandler(async (_req, res) => {
      const dbModels = typeof store.listImageModels === 'function'
        ? await store.listImageModels({ activeOnly: true })
        : [];
      const source = dbModels.length ? dbModels : IMAGE_MODELS;
      res.json({
        models: source.map((m) => ({
          id: m.id,
          name: m.name,
          badge: m.badge,
          description: m.description,
          baseCredits: m.baseCredits,
        })),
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
        modelId: req.body?.modelId || 'flux-schnell',
        size: req.body?.size || '1024x1024',
        quality: req.body?.quality || 'standard',
        n: req.body?.n ?? 1,
        style: req.body?.style || '',
        referenceImage: req.body?.referenceImage || '',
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

  app.delete(
    '/billing/images/:taskId',
    requireUser,
    asyncHandler(async (req, res) => {
      const deleted = await store.deleteImageTask(req.params.taskId, req.userId);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '作品不存在' });
      }
      const dir = getGeneratedDir();
      for (const img of deleted.images || []) {
        if (img.filename) {
          const target = path.join(dir, path.basename(img.filename));
          if (fs.existsSync(target)) {
            fs.unlinkSync(target);
          }
        }
      }
      res.json({ ok: true });
    }),
  );

  app.use('/billing/images/file', express.static(getGeneratedDir(), { maxAge: '7d' }));
}

module.exports = { registerImageRoutes };
