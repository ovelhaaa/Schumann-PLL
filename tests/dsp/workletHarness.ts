/**
 * Node.js AudioWorklet execution harness for testing the exact PLL_PROCESSOR_CODE
 * string executed by Web Audio in browsers.
 */

import { PLL_PROCESSOR_CODE } from '../../src/dsp/PllWorklet';
import type { SchumannPllParams, TelemetryFrame } from '../../src/dsp/types';
import { DEFAULT_PLL_PARAMS } from '../../src/dsp/types';

export interface WorkletRunResult {
  output: Float32Array;
  telemetry: TelemetryFrame[];
}

interface WorkletMessagePort {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: (data: unknown) => void;
}

interface WorkletProcessorInstance {
  port: WorkletMessagePort;
  process: (inputs: Float32Array[][], outputs: Float32Array[][]) => boolean;
}

export interface WorkletHarness {
  setParams: (params: Partial<SchumannPllParams>) => void;
  setSource: (source: string) => void;
  setInputGain: (gain: number) => void;
  processSignal: (input: Float32Array) => WorkletRunResult;
  processSynthetic: (numSamples: number) => WorkletRunResult;
}

export function createWorkletHarness(
  fs: number = 48000,
  initialParams: Partial<SchumannPllParams> = {},
  initialSource: string = 'file',
  initialInputGain: number = 1.0
): WorkletHarness {
  const postedMessages: Array<{ type: string; telemetry: TelemetryFrame }> = [];

  class MockAudioWorkletProcessor {
    public port: WorkletMessagePort;
    constructor() {
      this.port = {
        onmessage: null,
        postMessage: (data: unknown) => {
          const msg = data as { type: string; telemetry: TelemetryFrame };
          if (msg && msg.type === 'TELEMETRY') {
            postedMessages.push(msg);
          }
        },
      };
    }
  }

  let registeredClass: (new () => WorkletProcessorInstance) | null = null;

  const factory = new Function(
    'AudioWorkletProcessor',
    'sampleRate',
    'registerProcessor',
    PLL_PROCESSOR_CODE
  );
  factory(
    MockAudioWorkletProcessor,
    fs,
    (_name: string, cls: new () => WorkletProcessorInstance) => {
      registeredClass = cls;
    }
  );

  if (!registeredClass) {
    throw new Error('Failed to register SchumannPllWorkletProcessor from PLL_PROCESSOR_CODE');
  }

  const processor = new (registeredClass as new () => WorkletProcessorInstance)();

  const sendMessage = (data: unknown) => {
    if (processor.port.onmessage) {
      processor.port.onmessage({ data });
    }
  };

  sendMessage({
    type: 'UPDATE_PARAMS',
    params: { ...DEFAULT_PLL_PARAMS, ...initialParams },
  });
  sendMessage({ type: 'SET_SOURCE', source: initialSource });
  sendMessage({ type: 'SET_GAIN', gain: initialInputGain });

  const processBlocks = (input: Float32Array | null, totalSamples: number): WorkletRunResult => {
    postedMessages.length = 0;
    const output = new Float32Array(totalSamples);
    const blockSize = 128;
    const inBlock = new Float32Array(blockSize);
    const outBlock = new Float32Array(blockSize);
    const inputs: Float32Array[][] = input ? [[inBlock]] : [[]];
    const outputs: Float32Array[][] = [[outBlock]];

    for (let offset = 0; offset < totalSamples; offset += blockSize) {
      const len = Math.min(blockSize, totalSamples - offset);
      if (input) {
        inBlock.fill(0);
        inBlock.set(input.subarray(offset, offset + len), 0);
      }
      outBlock.fill(0);
      processor.process(inputs, outputs);
      output.set(outBlock.subarray(0, len), offset);
    }

    return {
      output,
      telemetry: postedMessages.map((m) => m.telemetry),
    };
  };

  return {
    setParams: (params) => sendMessage({ type: 'UPDATE_PARAMS', params }),
    setSource: (source) => sendMessage({ type: 'SET_SOURCE', source }),
    setInputGain: (gain) => sendMessage({ type: 'SET_GAIN', gain }),
    processSignal: (input) => processBlocks(input, input.length),
    processSynthetic: (numSamples) => processBlocks(null, numSamples),
  };
}
