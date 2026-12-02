/**
 * Every model Airtime downloads, pinned by size and SHA-256.
 * Sizes and hashes come from the Hugging Face and GitHub release APIs (checked 2026-12-02).
 */
export interface ModelFile {
  fileName: string
  url: string
  sizeBytes: number
  sha256: string
}

export interface ModelBundle {
  id: string
  label: string
  role: string
  license: string
  files: ModelFile[]
}

const HF = 'https://huggingface.co'
const SHERPA_RELEASES = 'https://github.com/k2-fsa/sherpa-onnx/releases/download'

/** pyannote segmentation-3.0 (int8 ONNX export by sherpa-onnx): finds who speaks when. */
export const segmentation: ModelBundle = {
  id: 'segmentation',
  label: 'pyannote segmentation 3.0',
  role: 'Finds the stretches where someone is speaking',
  license: 'MIT',
  files: [
    {
      fileName: 'pyannote-segmentation-3.0.int8.onnx',
      url: `${HF}/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0/resolve/main/model.int8.onnx`,
      sizeBytes: 1_540_506,
      sha256: 'd582f4b4c6b48205de7e0643c57df0df5615a3c176189be3fc461e9d18827b5d',
    },
  ],
}

/** WeSpeaker ResNet34 (VoxCeleb): turns each stretch into a voice fingerprint for clustering. */
export const speakerEmbedding: ModelBundle = {
  id: 'speaker-embedding',
  label: 'WeSpeaker ResNet34',
  role: 'Tells voices apart',
  license: 'Apache-2.0',
  files: [
    {
      fileName: 'wespeaker_en_voxceleb_resnet34.onnx',
      url: `${SHERPA_RELEASES}/speaker-recongition-models/wespeaker_en_voxceleb_resnet34.onnx`,
      sizeBytes: 26_534_365,
      sha256: '5ef208a9da1453335308a6b6f4e6dfbd7e183a38b604de0a57664f45d257fe94',
    },
  ],
}

/** NVIDIA NeMo Citrinet-512 (int8 CTC): English speech to text. */
export const transcriber: ModelBundle = {
  id: 'transcriber',
  label: 'NeMo Citrinet-512',
  role: 'Writes down what was said',
  license: 'Apache-2.0',
  files: [
    {
      fileName: 'citrinet-512.int8.onnx',
      url: `${HF}/csukuangfj/sherpa-onnx-nemo-ctc-en-citrinet-512/resolve/main/model.int8.onnx`,
      sizeBytes: 38_048_112,
      sha256: 'fc42a69b0c113c3188a15487652b10564584255dbcb093b3d543334c898af1eb',
    },
    {
      fileName: 'citrinet-512.tokens.txt',
      url: `${HF}/csukuangfj/sherpa-onnx-nemo-ctc-en-citrinet-512/resolve/main/tokens.txt`,
      sizeBytes: 11_022,
      sha256: '59871033644250362d7321788f7f2c4d7ed0fa07a8cdc32b997b941e5f51bb4f',
    },
  ],
}

/**
 * Liquid AI LFM2.5-350M, Q4_0 GGUF: writes the summary and next steps.
 * The 230M model was tried first; in testing it repeated the transcript instead of summarizing it.
 */
export const languageModel: ModelBundle = {
  id: 'lfm2.5-350m',
  label: 'Liquid LFM2.5 350M',
  role: 'Writes the summary and next steps',
  license: 'LFM Open License v1.0',
  files: [
    {
      fileName: 'LFM2.5-350M-Q4_0.gguf',
      url: `${HF}/LiquidAI/LFM2.5-350M-GGUF/resolve/main/LFM2.5-350M-Q4_0.gguf`,
      sizeBytes: 219_309_792,
      sha256: '85e32858daafad55b7bcd6b97a1343ee0661188e8036f9862d14d6b563142f50',
    },
  ],
}

export const speechBundles: readonly ModelBundle[] = [segmentation, speakerEmbedding, transcriber]

/** Everything the app downloads: about 285 MB. */
export const allBundles: readonly ModelBundle[] = [...speechBundles, languageModel]

export function bundleSizeBytes(bundles: readonly ModelBundle[]): number {
  let total = 0
  for (const bundle of bundles) {
    for (const file of bundle.files) total += file.sizeBytes
  }
  return total
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`
  return `${bytes} B`
}
