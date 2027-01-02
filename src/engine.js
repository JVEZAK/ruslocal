// RunsLocal engine — shared by the live tool (browser) and the static page builder (Node).
// v9.9 · data Jan 2, 2027
(function (root) {
  const VERSION = "v9.9";
  const DATA_DATE = "Jan 2, 2027";

  // Hardware: name, memory GB, bandwidth GB/s, kind (d = discrete GPU, u = unified memory, c = CPU only)
  const HW = [
    ["NVIDIA", [
      ["RTX 5090", 32, 1792, "d"], ["RTX 5080", 16, 960, "d"], ["RTX 5070 Ti", 16, 896, "d"], ["RTX 5070", 12, 672, "d"],
      ["RTX 5060 Ti 16GB", 16, 448, "d"], ["RTX 5060 Ti 8GB", 8, 448, "d"], ["RTX 5060", 8, 448, "d"], ["RTX 5050", 8, 320, "d"],
      ["RTX 4090", 24, 1008, "d"], ["RTX 4080 Super", 16, 736, "d"], ["RTX 4080", 16, 717, "d"], ["RTX 4070 Ti Super", 16, 672, "d"],
      ["RTX 4070 Ti", 12, 504, "d"], ["RTX 4070 Super", 12, 504, "d"], ["RTX 4070", 12, 504, "d"], ["RTX 4060 Ti 16GB", 16, 288, "d"],
      ["RTX 4060 Ti 8GB", 8, 288, "d"], ["RTX 4060", 8, 272, "d"],
      ["RTX 3090 Ti", 24, 1008, "d"], ["RTX 3090", 24, 936, "d"], ["RTX 3080 Ti", 12, 912, "d"], ["RTX 3080 12GB", 12, 912, "d"],
      ["RTX 3080 10GB", 10, 760, "d"], ["RTX 3070", 8, 448, "d"], ["RTX 3060 Ti", 8, 448, "d"], ["RTX 3060 12GB", 12, 360, "d"],
      ["RTX 2080 Ti", 11, 616, "d"], ["RTX 2060", 6, 336, "d"], ["RTX 3050 6GB", 6, 168, "d"], ["RTX PRO 6000 Blackwell", 96, 1792, "d"], ["RTX PRO 5000 Blackwell 72GB", 72, 1344, "d"], ["RTX PRO 5500 Blackwell", 84, 1398, "d"], ["RTX 6000 Ada", 48, 960, "d"], ["RTX A6000", 48, 768, "d"], ["DGX Spark 128GB", 128, 273, "u"], ["DGX Spark 64GB", 64, 273, "u"], ["RTX Spark 128GB", 128, 301, "u"]]],
    ["AMD", [
      ["Radeon AI PRO R9700 32GB", 32, 640, "d"], ["RX 9070 XT", 16, 640, "d"], ["RX 9070", 16, 640, "d"], ["RX 9070 GRE", 12, 432, "d"], ["RX 9060 XT 16GB", 16, 320, "d"], ["RX 7900 XTX", 24, 960, "d"],
      ["RX 7900 XT", 20, 800, "d"], ["RX 7800 XT", 16, 624, "d"], ["RX 7700 16GB", 16, 624, "d"], ["RX 7700 XT", 12, 432, "d"], ["RX 7600", 8, 288, "d"], ["RX 6800 XT", 16, 512, "d"], ["RX 6700 XT", 12, 384, "d"], ["RX 6600", 8, 224, "d"], // v8.3: RX 6700 XT (12 GB GDDR6, 384 GB/s) and RX 6600 (8 GB GDDR6, 224 GB/s) per AMD product pages
      ["Ryzen AI Max+ PRO 495 192GB", 192, 273, "u"], ["Ryzen AI Max+ 395 128GB", 128, 256, "u"], ["Ryzen AI Max+ 395 64GB", 64, 256, "u"]]], // v8.8: Ryzen AI Max+ PRO 495 (192 GB 256-bit LPDDR5x-8533, 273 GB/s, up to 160 GB as graphics memory, per AMD product pages)
    ["Intel", [["Arc Pro B70 32GB", 32, 608, "d"], ["Arc Pro B65 Super 32GB", 32, 608, "d"], ["Arc B580", 12, 456, "d"], ["Arc A770 16GB", 16, 560, "d"]]],
    ["Apple (unified memory)", [
      ["M3 Ultra 512GB", 512, 819, "u"], ["M3 Ultra 256GB", 256, 819, "u"], ["M3 Ultra 96GB", 96, 819, "u"],
      ["M5 Max 128GB", 128, 614, "u"], ["M5 Max 64GB", 64, 614, "u"], ["M5 Max 36GB", 36, 460, "u"],
      ["M5 Pro 64GB", 64, 307, "u"], ["M5 Pro 24GB", 24, 307, "u"],
      ["M4 Max 128GB", 128, 546, "u"], ["M4 Max 64GB", 64, 546, "u"], ["M4 Max 36GB", 36, 410, "u"],
      ["M4 Pro 48GB", 48, 273, "u"], ["M4 Pro 24GB", 24, 273, "u"],
      ["M5 32GB", 32, 153, "u"], ["M5 16GB", 16, 153, "u"], ["M4 32GB", 32, 120, "u"], ["M4 16GB", 16, 120, "u"],
      ["M3 8GB", 8, 100, "u"]]], // v8.2: M3 8GB (base MacBook Air M3; 100 GB/s per Apple tech specs)
    ["No GPU", [["CPU only", 0, 0, "c"]]]
  ];

  // Models: name, total params B, active params B, KV cache GB per 8K tokens (fp16 estimate), tags, note
  const MODELS = [
    ["Qwen3.8 27B", 27.8, 27.8, 0.6, "coding", "Best single-GPU model (Aug 2026)"],
    ["Gemma 4 31B", 30.7, 30.7, 0.7, "general · vision", "Google's largest dense Gemma"],
    ["Gemma 4 26B A4B", 25.2, 3.8, 0.6, "MoE · vision", "Fast MoE, ~4B active"],
    ["Gemma 4 12B", 12, 12, 0.5, "general · vision · audio", "Strong mid-size all-rounder"],
    ["Gemma 4 E4B", 8, 4.5, 0.3, "small · vision · audio", "Laptop-class"],
    ["Gemma 4 E2B", 5.1, 2.3, 0.2, "small · vision · audio", "Phone and edge class"],
    ["MedGemma 2 26B A4B", 25.2, 3.8, 0.6, "medical · MoE · vision", "Google, Dec 3, 2026; medical fine-tune of Gemma 4 26B A4B, validated to 128K context; HAI-DEF terms, gated on Hugging Face; not for diagnosis"],
    ["MedGemma 2 E4B", 8, 4.5, 0.3, "medical · small · vision · audio", "Google, Dec 3, 2026; medical fine-tune of Gemma 4 E4B for offline/edge use, validated to 128K context; HAI-DEF terms, gated; not for diagnosis"],
    ["Qwen4 35B-A3B", 56, 3, 0.2, "MoE · vision", "Alibaba Qwen, open weights on Hugging Face Dec 4, 2026, Apache 2.0; first open-weight Qwen4 model; ~35B main params + ~20.5B per-layer n-gram (engram) embedding table = ~56B total, ~3B active (8 routed + 1 shared of 256 experts); 40 layers (30 Gated DeltaNet + 10 Qwen Sparse Attention), so a small KV cache; text, image and video input, 1M context; day-0 llama.cpp, Ollama, MLX and vLLM support. Sizes here count the n-gram table; llama.cpp can leave it on disk (Q4_K_M ~22 GB resident per ggml-org), so 24 GB cards and 32 GB Macs run it in practice"],
    ["Qwen3.6 35B-A3B", 35, 3, 0.5, "MoE · coding", "Agentic coder, ~3B active"],
    ["Qwen3.6 27B", 27, 27, 0.6, "coding", "Dense, strong at code"],
    ["Qwen3.5 9B", 9.7, 9.7, 0.5, "general", "Good 8 GB pick"],
    ["Qwen3.5 122B-A10B", 122, 10, 0.8, "MoE", "Workstation / big Mac class"],
    ["Mistral Small 4 119B-A6B", 119, 6, 0.5, "MoE · vision", "Mistral AI, Mar 16, 2026; open weights on Hugging Face, Apache 2.0; 119B total, 6B active per token (8B incl. embeddings; 128 experts, 4 active), text + image input, configurable reasoning, 256K context; runs in llama.cpp; was missing; Q4_K_M ~73 GB at 8K, fits a 128 GB Mac or DGX Spark"],
    ["Sarvam-105B", 106, 10.3, 0.3, "MoE · multilingual", "Sarvam AI (India), Mar 2026; open weights on Hugging Face, Apache 2.0; ~106B total, 10.3B active (128 experts, top-8, one shared), MLA attention, text only, 23 languages incl. 22 Indian languages, 128K context; community GGUF quants; was missing"],
    ["Qwen3.8-Flash-Next", 176, 6, 0.6, "MoE", "125B + n-gram table, 6B active"],
    ["Nemotron 3.5 Lightning 30B-A3B", 30, 3, 0.3, "MoE · agentic", "NVIDIA hybrid Mamba, ~3B active, 1M context"],
    ["gpt-oss-20b", 21, 3.6, 0.4, "MoE · reasoning", "OpenAI open-weight, Apache 2.0"],
    ["gpt-oss-120b", 117, 5.1, 0.6, "MoE · reasoning", "Needs ~64 GB+"],
    ["Phi-4 14B", 14.7, 14.7, 1.6, "reasoning", "Microsoft, 16K context"],
    ["Ministral 3 3B", 3.8, 3.8, 0.3, "small", "Tiny and quick"],
    ["Mistral Small 3.1 24B", 24, 24, 1.3, "general", "Reliable mid-size"],
    ["Granite 4.1 8B", 8.8, 8.8, 1.3, "general", "IBM, Apr 2026; dense, Apache 2.0, 128K context"],
    ["Granite 4.2 30B", 29.3, 29.3, 0.3, "general", "IBM hybrid, light cache"],
    ["Hermes 4.3 36B", 36.2, 36.2, 1.5, "general", "Nous Research"],
    ["Apertus 1.5 8B", 9, 9, 1.1, "general · vision", "Swiss AI (ETH/EPFL), Jul 2026; dense, ~9B params per Hugging Face, Apache 2.0 (gated), fully open data, image input, 262K context"],
    ["Apertus 1.5 70B", 70, 70, 2.7, "general · vision", "Swiss AI (ETH/EPFL), Jul 2026; dense, Apache 2.0, fully open data, 1,800+ languages, 262K context"],
    ["Llama 3.3 70B", 70.6, 70.6, 2.6, "general", "Classic 70B"],
    ["Llama 4 Scout", 109, 17, 1.5, "MoE · vision", "17B active"],
    ["GLM-5.3-Flash", 320, 18, 1.5, "MoE · coding", "Strongest MIT-licensed mid model"],
    ["DeepSeek V4.1-Flash", 552, 16, 0.6, "MoE · coding", "Frontier open weights, 1M context; updated -1214 weights (agentic/computer-use refresh) released Dec 14, 2026, same API"],
    ["Muse Spark Open 816B-A42B", 816, 42, 2.1, "MoE · vision", "Meta, Oct 2026; 42B active, 1M context"],
    ["Mellum2.1 12B-A2.5B Thinking", 12, 2.5, 0.1, "MoE · coding", "JetBrains coding agent model, Apache 2.0"],
    ["LFM2.5 24B-A2B", 24, 2.45, 0.2, "MoE · agentic", "Liquid AI hybrid conv/attention, Oct 2026; 131K context"],
    ["Reflection Beam 501B-A23B", 501, 23, 1.0, "MoE · coding", "Reflection AI, Oct 2026; Apache 2.0, agentic coding"],
    ["Nemotron 3.5 Bolt 74B-A9B", 74, 9, 0.4, "MoE · vision", "NVIDIA hybrid Mamba, Oct 2026; official 2-bit build is ~22 GB"],
    ["Nemotron 3.5 Super VL 120B-A12B", 120, 12, 0.6, "MoE · vision", "NVIDIA hybrid Mamba, Oct 2026; 1M context"],
    ["Kolibri-1 78B-A3.5B", 78.1, 3.46, 0.3, "MoE", "Aleph Alpha, Oct 2026; Apache 2.0, mostly sliding-window attention"],
    ["Step 5 Preview 600B-A27B", 600, 27, 1.0, "MoE · vision", "StepFun, Oct 2026; long-horizon agents, 1M context"],
    ["Jais 3 32B", 34.78, 34.78, 2.0, "general · Arabic", "MBZUAI/IFM, Oct 2026; Apache 2.0, Arabic-English, 512K context"],
    ["Jais 3 MoVA 36B-A4B", 37.44, 5.95, 1.0, "MoE · Arabic", "MBZUAI/IFM, Oct 2026; ~6B active, 512K context"],
    ["MiniMax M3.1 Flash 428B-A23B", 428, 23, 0.8, "MoE · vision", "MiniMax, weights Oct 23, 2026; ~23B active, 1M context, community license"],
    ["Recursive Flint 40B-A2.5B", 39.8, 2.5, 0.3, "MoE · coding", "Recursive, Oct 2026; Apache 2.0 local coding agent model, 262K context"],
    ["Recursive Flint 1.1 40B-A2.5B", 39.8, 2.5, 0.3, "MoE · coding", "Recursive, Dec 2, 2026; Apache 2.0, same base as Flint 1.0 re-post-trained for coding agents and tool use, 262K context; Ollama Q4_K_M download 24 GB"],
    ["Nanbeige4.3 33B", 33.1, 33.1, 1.7, "coding · agentic", "BOSS Zhipin Nanbeige Lab, Oct 2026; dense, Apache 2.0, 512K context"],
    ["Nemotron 3.5 Bolt E4B", 8, 4.5, 0.3, "small · agentic", "NVIDIA, Oct 23, 2026; post-trained from Gemma 4 E4B, 64K context"],
    ["LFM3 1.7B", 1.73, 1.73, 0.1, "small · agentic", "Liquid AI, Oct 27, 2026; tri-hybrid conv/attention, 256K context, LFM Open License"],
    ["Mistral Large 4", 1050, 52, 0.7, "MoE · vision", "Mistral AI, weights Oct 29, 2026; 1.05T total, 52B active (per Mistral docs and the A52B checkpoint), 1M context, Mistral open-weight license"],
    ["Kimi K3", 2800, 104, 0.3, "MoE · vision", "Moonshot AI, weights Jul 2026; 2.8T total, 104B active, hybrid KDA/MLA attention, 1M context, Kimi K3 License; needs a multi-GPU server"],
    ["Kimi K3.1 Pro", 2800, 104, 0.3, "MoE · vision", "Moonshot AI, weights Nov 2026; post-trained Kimi K3 (2.8T total, 104B active), 1M context, Kimi K3.1 Pro License; needs a multi-GPU server"],
    ["Amazon Ergo 1.0", 1100, 55, 0.6, "MoE · coding · agentic", "Amazon, open weights on Hugging Face Dec 1, 2026 (Amazon-FMR/Ergo); 1.1T total, 55B active per token, text-only, 1M context, Amazon Ergo Open-Weights License; built for agentic coding; vLLM and SGLang support from day one; needs a multi-GPU server or 1 TB-class memory"],
    ["Tencent Hy4", 770, 49, 0.8, "MoE · vision", "Tencent, full open weights Nov 4, 2026 (preview Aug 28); 770B total, 49B active, vision and computer use, 1M context; needs a multi-GPU server"],
    ["Ripple-65B Preview", 65, 65, 1.0, "coding · agentic", "Ricursive Intelligence, Nov 4, 2026; dense, Apache 2.0, hybrid sliding-window/global attention, 1M context"],
    ["LongCat-2.5", 1600, 48, 0.8, "MoE · vision", "Meituan, full open weights Nov 9, 2026; ~1.6T total, ~48B active, native multimodal agent model, MIT license; needs a multi-GPU server"],
    ["Inkling-Small 276B-A12B", 276, 12, 0.5, "MoE · vision", "Thinking Machines Lab, Jul 30, 2026; 276B total, 12B active, hybrid local/global attention, 1M context, Apache 2.0"],
    ["Inkling 975B-A41B", 975, 41, 1.0, "MoE · vision", "Thinking Machines Lab, Jul 15, 2026; 975B total, 41B active, hybrid local/global attention, 1M context, Apache 2.0; needs a multi-GPU server"],
    ["Inkling 2 Small 594B-A17B", 594, 17, 0.6, "MoE · vision", "Thinking Machines Lab, announced Nov 5, 2026, weights Nov 12, 2026; 594B total, 17B active, image input, Apache 2.0; fits a 512 GB Mac at Q4"],
    ["ERNIE 5.5 Flash Base 280B-A14B", 280, 14, 0.5, "MoE · base", "Baidu, weights Nov 5, 2026; 280B total, ~14B active, hybrid MLA/HCA attention, 1M context, ERNIE 5.5 Flash license; base pretraining checkpoint (not chat-tuned yet)"],
    ["ERNIE 5.5 Flash Preview 280B-A14B", 280, 14, 0.5, "MoE · coding · agentic", "Baidu, open weights on Hugging Face Nov 23-24, 2026 (default FP8 with MXFP4 experts, plus FP8 and BF16 repos); first post-trained (chat/thinking) checkpoint of ERNIE 5.5 Flash Base: 280B total, ~14B active, 1M context, Apache 2.0; reference serving is vLLM/SGLang, no official GGUF yet; fits a 256 GB Mac at Q4"],
    ["Muse Glimmer 30B", 29.6, 29.6, 0.5, "general · vision", "Meta, Aug 10, 2026; dense, Apache 2.0, image input, alternating local/global attention, 128K context; official Q4_K_M GGUF is ~17 GB"],
    ["Nex-N2.6 321B-A18B", 321, 18, 1.5, "MoE · agentic · vision", "Nex AGI, open weights on Hugging Face ~Nov 14, 2026; post-trained on GLM-5.3-Flash (320B total, 18B active), Apache 2.0, image input, 262K context; official repo ships FP8 weights (~328 GB)"],
    ["Tencent Hy4 Flash 220B-A12B", 220, 12, 0.2, "MoE · vision", "Tencent, open weights on Hugging Face Nov 17, 2026 (instruct, FP8 and base); ~220B total incl. 63.5B Engram n-gram tables (Tencent quotes 224B), ~12B active, image input, 1M context, hybrid attention with a small KV cache, Tencent Hy License (Apache 2.0-based with extra terms for very large services); fits a 256 GB Mac at Q4"],
    ["Sage S2.1 Flash 320B-A18B", 320, 18, 1.5, "MoE · science · vision", "InternLM / Shanghai AI Lab, open weights on Hugging Face Nov 15, 2026 (BF16, ~645 GB); 320B total, ~18B active, GLM-5.3-Flash architecture, MIT license, image input, 1M context; scientific reasoning model, reference serving is vLLM/SGLang"],
    ["Inkling 2 Mini 26B-A3B", 26.4, 5.4, 0.5, "MoE · vision", "Thinking Machines Lab, open weights on Hugging Face Nov 20, 2026; 26.4B total, 3.4B unique active (5.4B with looped middle layers), image input, Apache 2.0; native NVFP4 build is ~20 GB; runs in Ollama, mainline llama.cpp support still pending"],
    ["Kolibri-1.1 75B-A3.4B", 75.1, 3.44, 0.3, "MoE · reasoning", "Aleph Alpha, released Nov 23, 2026 on Hugging Face; 75.1B total, 3.44B active, German and English, text only, Apache 2.0, 262K context; official GGUF for llama.cpp, vLLM via Aleph Alpha plugin"],
    ["Raon-1 mini 29B-A4B", 28.8, 4.3, 0.2, "MoE · Korean", "KRAFTON, open weights on Hugging Face Nov 2026; 28.8B total, 4.3B active, hybrid linear attention + MLA, Korean and English, text only, Apache 2.0, 262K context; official GGUF needs KRAFTON's llama.cpp fork for now, MLX build available"],
    ["Muse Glimmer 1.5 30B", 29.6, 29.6, 0.5, "general · vision · agentic", "Meta, Dec 18, 2026; same dense architecture as Muse Glimmer 30B (29.6B incl. vision encoder), Apache 2.0, text + image + video input, 1M+ context, better agentic tool use; official INT4 Q4_K GGUF is 15.7 GB"], // v8.6
    ["Mistral 5 Nano 95B-A7B", 95.2, 6.7, 0.5, "MoE · vision · preview", "Mistral AI with NVIDIA, Dec 17, 2026 public preview; open weights on Hugging Face (NemoChonk-Nano-95B-A7B-Preview), 95.2B total, 6.7B active incl. 1.6B vision encoder, 1M context, Mistral Ecosystem Open Weight License"], // v8.6
    ["Mistral 5 Flash 422B-A24B", 422.1, 24.1, 0.8, "MoE · vision · preview", "Mistral AI with NVIDIA, Dec 17, 2026 public preview; open weights on Hugging Face (NemoChonk-Flash-422B-A24B-Preview), 422.1B total, 24.1B active, text + image input, 1M context, linear-attention hybrid, Mistral Ecosystem Open Weight License; Mistral recommends its own vLLM fork, and the maker states no llama.cpp support yet; Q4-size weights need a 512 GB Mac or a multi-GPU server"], // v8.7
    ["INTELLECT-4 284B-A13B", 284, 13, 0.6, "MoE · agentic", "Prime Intellect, Dec 18, 2026; post-trained from DeepSeek-V4-Flash-Base for long-running agent work, 284B total, 13B active, text only, 1M context, MIT license; calls tools by writing Python; the maker documents vLLM only (nightly build for now), no official GGUF"], // v8.7
    ["Nemotron Cascade 3 30B-A3B", 31.6, 3, 0.3, "MoE · coding · agentic", "NVIDIA, Dec 18, 2026 (Nemotron-Labs-Cascade-3-30B-A3B); agentic coding model with tool calling, 31.6B total, ~3B active, hybrid Mamba (only 6 of 52 layers use attention), up to 1M context, OpenMDW 1.1 license; community GGUFs run in llama.cpp"], // v8.7
    ["Ling-3.3-flash 560B-A25B", 560, 25, 0.4, "MoE · vision", "inclusionAI (Ant Group), open weights on Hugging Face Dec 2026 (card live by Dec 25-26); 560B total, 25B active (512 routed + 1 shared experts, 8 active), hybrid-linear attention (63 of 72 layers linear), text + image + video input, 1M context, MIT license; the card names no official GGUF; needs a 512 GB Mac or multi-GPU server"], // v9.3
    ["Qwen3.8 2.4T-A95B", 2400, 95, 0.8, "MoE · reasoning", "Alibaba Qwen, open weights on Hugging Face Aug 13, 2026 (open checkpoint of Qwen3.8-Max); 2.4T total, 95B active (512 experts, 10 routed + 1 shared), 92 layers with hybrid attention (69 Gated DeltaNet linear, 23 full), text only, thinking always on, 262K context (up to ~1M), custom Qwen3.8-Max license; BF16 and FP8 weights; needs a multi-GPU server"], // v9.9
  ];

  const QUANTS = [["Q8_0", 8.5], ["Q6_K", 6.56], ["Q5_K_M", 5.69], ["Q4_K_M", 4.85], ["Q3_K_M", 3.91], ["IQ2_M", 2.7]];
  const OVERHEAD = 0.5;

  const flat = [];
  HW.forEach(([, list]) => list.forEach(h => flat.push(h)));

  function slug(s) { return s.toLowerCase().replace(/\+/g, "-plus").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

  function usableMem(hw, ram) {
    if (hw[3] === "d") return Math.max(0, hw[1] - 0.6);
    if (hw[3] === "u") return hw[1] * 0.72;
    return Math.max(0, ram - 6) * 0.9;
  }

  function evaluate(m, hw, ram, ramBw, ctx) {
    const P = m[1], A = m[2], kv = m[3] * ctx / 8192;
    const kind = hw[3];
    const gpuMem = kind === "c" ? 0 : usableMem(hw, ram);
    const ramMem = (kind === "d" || kind === "c") ? Math.max(0, ram - 6) * 0.9 : 0;
    const gpuBw = kind === "c" ? ramBw : hw[2];
    const need = b => P * b / 8 + kv + OVERHEAD;
    const res = (tier, q, b, n, cap, frac) => {
      const act = A * b / 8; let tps = 0;
      if (tier === "gpu" || tier === "squeeze") tps = gpuBw * 0.6 / act;
      else if (tier === "cpu") tps = ramBw * 0.6 / act;
      else if (tier === "off") tps = 1 / (act * frac / (gpuBw * 0.6) + act * (1 - frac) / (ramBw * 0.6));
      return { tier, q, need: n, cap, tps };
    };
    const pool = kind === "c" ? ramMem : gpuMem;
    for (const [qn, b] of QUANTS.slice(0, 4)) if (need(b) <= pool) return res(kind === "c" ? "cpu" : "gpu", qn, b, need(b), pool, 1);
    // Order when Q4 doesn't fit on the GPU (v1.3):
    // MoE models offload well, so Q4 + offload beats a low-bit squeeze. Dense models
    // prefer Q3 on the GPU, then Q4 + offload, and only then IQ2 as a last resort.
    const b4 = 4.85, n4 = need(b4);
    const canOff = kind === "d" && n4 <= gpuMem + ramMem;
    const offload = () => res("off", "Q4_K_M", b4, n4, gpuMem, Math.min(1, gpuMem / n4));
    const moe = A < P * 0.5;
    if (canOff && moe) return offload();
    if (kind !== "c" && need(3.91) <= gpuMem) return res("squeeze", "Q3_K_M", 3.91, need(3.91), gpuMem, 1);
    if (canOff) return offload();
    if (kind !== "c" && need(2.7) <= gpuMem) return res("squeeze", "IQ2_M", 2.7, need(2.7), gpuMem, 1);
    return res("no", "Q4_K_M", b4, n4, pool, 0);
  }

  const TIER = { gpu: ["Runs on GPU", "t-gpu"], cpu: ["Runs on CPU", "t-squeeze"], squeeze: ["Lower quality fit", "t-squeeze"], off: ["Needs offload", "t-off"], no: ["Too big", "t-no"] };
  const ORDER = { gpu: 0, cpu: 1, squeeze: 2, off: 2, no: 4 };
  function fmtTps(t) { if (!t) return "—"; if (t >= 150) return "150+"; return t >= 10 ? String(Math.round(t)) : t.toFixed(1); }
  function speedWord(t) { if (!t) return "won't load"; if (t >= 30) return "fast"; if (t >= 10) return "usable"; if (t >= 3) return "slow"; return "crawl"; }
  function rank(hw, ram, ramBw, ctx) {
    return MODELS.map(m => ({ m, r: evaluate(m, hw, ram, ramBw, ctx) }))
      .sort((a, b) => ORDER[a.r.tier] - ORDER[b.r.tier] || b.r.tps - a.r.tps || a.m[1] - b.m[1]);
  }

  const RL = { VERSION, DATA_DATE, HW, MODELS, QUANTS, OVERHEAD, flat, slug, usableMem, evaluate, TIER, ORDER, fmtTps, speedWord, rank };
  root.RL = RL;
  if (typeof module !== "undefined") module.exports = RL;
})(typeof window !== "undefined" ? window : globalThis);
