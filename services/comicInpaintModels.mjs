export const LAMA_INPAINT_MODEL = {
  id: 'Carve/LaMa-ONNX',
  label: 'LaMa 智能消除',
  directory: 'lama-inpaint',
  description: '本地 CPU 图像修复模型（Apache-2.0），涂抹压画文字后自动延展周边背景。',
  revision: 'c3c0c9e468934d62e79c329e35d82dd09ff8c444',
  files: [
    {
      name: 'lama_fp32.onnx',
      size: 208044816,
      sha256: '1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6',
      label: 'LaMa 修复模型',
    },
  ],
};
