import {
  getStoragePreferences,
  updateStoragePreferences,
} from './storage-locations.mjs';

// Docker 默认使用统一资源布局，保留已有存储配置。
const workspace = process.cwd();
const preferences = await getStoragePreferences(workspace);

if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
  throw new Error('存储配置格式无效');
}

if (!Object.hasOwn(preferences, 'resourceLayout') && !preferences.cacheDir) {
  await updateStoragePreferences({
    resourceLayout: 'unified',
  }, workspace);
}
