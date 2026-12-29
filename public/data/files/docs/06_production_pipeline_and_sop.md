# 06｜全 AI 驅動製作管線與自動化 SOP（AI-First Production Pipeline）

> 本文件是《骸樹低語：盧恩協議》的**核心生產手冊**。本專案**整體以 AI 製作**——從企劃、程式碼、Godot 場景與 Shader、2D 概念、3D 模型與綁骨、Blender 自動化優化、開頭動畫、雙軌配樂到語音音效，全部由 **「AI 代理（AI Agents）＋ 生成式 AI 工具鏈 ＋ 自動化腳本」** 驅動，人類僅負責 **創意把關（Curation）、規格審核與實機試玩驗收**。

---

## 一、 全 AI 驅動總製作管線（Agentic AI-First Architecture）

```mermaid
flowchart TD
    Human["人類總監 Human Director<br/>定調風格聖經 / 撰寫規格書 / 篩選抽卡 / 實機驗收"]

    Human -->|"Spec & Prompts"| AgentCode["AI 程式與引擎代理<br/>(LLM Coding Agent)"]
    Human -->|"Style Bible Prompts"| Gen2D["AI 2D 視覺生成<br/>(Nano Banana / Flux / MJ)"]
    Human -->|"Audio Briefs"| GenAud["AI 音樂與語音<br/>(Suno / Udio / ElevenLabs)"]

    Gen2D -->|"正交視圖"| Gen3D["AI 3D 模型生成<br/>(TRELLIS.2 / Hunyuan3D-2 / Tripo3D / Rodin)"]
    Gen2D -->|"20 張關鍵格"| GenVid["AI 影片生成<br/>(Veo / Kling / Runway)"]

    Gen3D -->|"raw .glb/.obj"| AutoBld["Blender Python 無頭自動化管線<br/>自動歸零 / 尺度校正 / 減面 / 碰撞盒 / 匯出 .glb"]
    AutoBld -->|"角色網格"| AutoRig["AI 自動綁骨與動作重定向<br/>(AccuRIG / Mixamo -> SkeletonProfileHumanoid)"]
    AutoBld -->|"場景/道具 .glb"| Godot["Godot 4.3+ (Forward+) 純文字專案<br/>(.gd / .tscn / .tres / .gdshader)"]
    AutoRig --> Godot

    GenVid -->|"FFmpeg 自動串接轉碼"| Godot
    GenAud -->|"Python/FFmpeg 自動濾波與對齊"| Godot
    AgentCode -->|"直接生成與修改所有文字檔"| Godot

    Godot -->|"Headless 語法檢查 + 人類試玩 QA"| Release["打包輸出 Windows .exe + 畢專論文實證數據"]
```

### 為什麼選擇「Godot 4 × 全 AI 製作」？
1. **100% 純文字驅動（Text-First Engine）**：Godot 的腳本（`.gd`）、場景樹（`.tscn`）、資料資源（`.tres`）、著色器（`.gdshader`）與專案設定（`project.godot`）皆為乾淨可讀的純文字檔。**AI Coding Agent 不只能寫程式碼，還能直接組裝場景、設定節點屬性、建立白模與修改物理層**，大幅減少人類在編輯器裡手動點選的重複勞動。
2. **無頭自動化驗證（Headless CI / Scripts）**：結合 `blender --background --python` 與 `godot --headless --check-only`，AI 生成的 3D 模型與程式碼可自動跑完減面、匯入與語法驗證。

---

## 二、 全 AI 工具鏈分工矩陣（AI Toolchain Matrix）

| 製作領域 | 主力 AI 工具／代理 | 輸入（人類提供） | 產出（AI 自動交付） | 人類審核時間目標 |
| :--- | :--- | :--- | :--- | :---: |
| **企劃、劇本與資料表** | LLM 企劃代理 | 一句話方向與修改意見 | `docs/*.md`、雙頻錄音 `.tres`、台詞與數值 JSON | 10 分鐘審閱 |
| **程式、Shader 與場景組裝** | AI Coding Agent（Antigravity 等） | `docs/04` 規格與實機回饋 | `.gd` 模組、`.gdshader`、`.tscn` 白模與介面、工具腳本 | 5 分鐘實機試玩 |
| **2D 風格聖經與正交圖** | Nano Banana (Imagen) / Flux / Midjourney | 鎖定版 Style Bible Prompt | 10 張風格關鍵圖、角色 A-Pose、建築模組正交圖、UI 圖示 | 4 選 1 抽卡定稿 |
| **3D 靜態與角色模型** | TRELLIS.2 / Hunyuan3D-2 / Hi3DGen / Tripo3D / Rodin | 定案正交視圖 | 高精度 3D 網格＋PBR 貼圖（`.glb`） | 檢視輪廓無破洞 |
| **3D 批次減面與 Godot 準備** | **AI 撰寫之 Blender Python 批次腳本** | 把原始檔丟進 `raw_assets/` | 自動縮放、歸零原點、減面、產出 `-colonly` 碰撞與 `.glb` | 0 分鐘（全自動） |
| **角色綁骨與動作庫** | AccuRIG / Mixamo + Godot `SkeletonProfileHumanoid` | 清理後的 A-Pose `.glb` | 標準人形骨架＋全角色共用 `AnimationLibrary` | 2 分鐘測試彎曲 |
| **90 秒開頭動畫** | 2D 關鍵格 → Veo / Kling / Runway → FFmpeg 腳本 | `docs/02` 20 鏡分鏡表 | 20 段 3～5 秒短片 → 串接字幕配音轉碼為 `.ogv` | 15 分鐘調剪節奏 |
| **雙軌音樂、語音與音效** | Suno / Udio + ElevenLabs + FFmpeg 音訊腳本 | 情緒關鍵詞與台詞文本 | 同 BPM 雙軌 `.ogg`、Radio EQ 無線電語音、3D 音效庫 | 5 分鐘試聽混音 |

---

## 三、 AI 風格聖經（Style Bible）與標準 Prompt 模板

為防止多工具 AI 產出產生「拼貼感」，**所有視覺生成強制套用同一組鎖定參數**：

### 1. 風格鎖定核心區塊（複製貼上必填）
- **正向風格核心 `[STYLE_CORE]`**：
  ```text
  dark sci-fi brutalist megastructure, Norse cosmic horror aesthetic, obsidian matte black alloy (#0B0E14), cold titanium steel (#2C3440), subtle glowing cyan holographic runes (#38E8FF), snowstorm industrial atmosphere, moody cinematic rim lighting, PBR realistic metal and frost textures, clean geometric silhouette
  ```
- **深淵共鳴變體 `[VOID_CORE]`**：
  ```text
  eldritch cosmic horror dark sci-fi, deep void violet-black (#0A0612), glowing bioluminescent astral nerve roots (#B347FF), floating non-Euclidean black obsidian monoliths, subtle chromatic aberration glitch, eerie biopunk fused with brutalist metal
  ```
- **負向排除詞 `[NEGATIVE]`**：
  ```text
  cyberpunk pink neon, anime cel-shading, cartoon, bright sunny day, medieval wooden tavern, warm fantasy gold, human bare face, exposed skin, asymmetrical broken limbs, noisy messy details, blurry, watermark, text overlay
  ```

### 2. 四類資產專屬 Prompt 模板

| 資產類型 | 標準 Prompt 模板 | AI 產出驗收鐵律 |
| :--- | :--- | :--- |
| **角色／敵人（圖生 3D 用）** | `3D game character concept, strict symmetrical A-pose, arms 45 degrees away from torso, legs slightly apart, full-body front view, [black Norse tactical exoskeleton with full-face glowing cyan visor helmet and exposed mechanical cybernetic left arm], isolated on flat neutral grey background, even flat ambient lighting, no ground shadow, [STYLE_CORE]` | 必須 **對稱 A-Pose、手腳不黏身體、無長飄帶、無裸露人臉、無投影陰影**。 |
| **模組化巨構建築／道具** | `3D game-ready modular prop, single isolated object, isometric three-quarter view, [brutalist black alloy cryogenic pipe gate with cyan holographic lock panel], solid neutral grey background, clean hard edges, flat studio lighting, [STYLE_CORE]` | 單一主體、乾淨直角邊界，利於自動化對齊網格拼裝。 |
| **開頭動畫關鍵格（16:9）** | `cinematic widescreen film still, 16:9, [massive obsidian sci-fi city carved inside a colossal frozen world tree trunk during raging blizzard, towering central dark spire with glowing cyan rings, megalophobia scale], volumetric fog, [STYLE_CORE]` | 同段落鎖定相同視覺參考圖（Style Reference）確保色調連戲。 |
| **無縫 PBR 環境貼圖** | `seamless tileable top-down game texture, [weathered dark obsidian steel floor grates covered with frost and faint cyan circuit lines], flat orthographic lighting, no perspective, PBR albedo map` | 生成後交由 AI 貼圖工具或腳本自動推導 Normal / Roughness / Emission 貼圖。 |

---

## 四、 六大「全 AI 自動化」製作 SOP

### SOP-1：AI 程式碼與 Godot 場景開發規範（Spec-Driven AI Coding）
讓 AI Coding Agent 穩定產出零崩潰 Godot 專案的五大規則：
1. **強制靜態型別**：所有 GDScript 一律加上型別註記（如 `func apply_damage(amount: float, is_void: bool) -> void:`），讓 Godot 編譯期即抓出錯誤。
2. **微模組檔案限制**：單一 `.gd` 腳本嚴格限制在 **150～250 行內**，職責單一（移動、鉤索、盾反、共鳴管理、UI 更新全拆開）。
3. **資料與邏輯徹底分離**：武器傷害、盧恩法術、錄音文本、敵人血量全部寫在 `resources/*.tres` 或 `resources/*.json`，讓 AI 改平衡不需碰核心邏輯。
4. **先驗證再進主專案**：每個新功能先讓 AI 在 `scenes/gyms/` 獨立跑通，並執行命令列靜態檢查：
   ```bash
   godot --headless --path godot_project --check-only --quit
   ```
5. **AI 輔助除錯紀律**：遇到報錯時，將 Godot Debugger 完整錯誤行號＋對應腳本丟給 AI 一次修復，嚴禁盲目重寫整個檔案。

### SOP-2：AI 3D 模型 → Blender Python 全自動清理管線
**不靠人工逐一在 Blender 手動減面！** 由 AI 撰寫一支共用的無頭腳本 `tools/blender_ai_clean.py`，每次批次處理整個 `raw_models/` 資料夾：
1. **自動執行的 6 項腳本操作**：
   - 清除雜物並將所有網格合併／套用變換（Apply Rotation & Scale）。
   - 依資產類別參數自動縮放至標準公尺尺度（主角 `1.85m`、建築模組對齊 `4m` 網格）並將正面朝向 `-Y`（匯出對應 Godot `-Z`）。
   - 自動將原點（Origin）移至物件底部幾何中心 `(0, 0, 0)`。
   - 依類別目標自動執行 `Decimate` 減面（保留銳利硬表面邊角 / Planar + Collapse 混合）並重算平整法線。
   - 針對建築與大型道具，自動複製低面數外殼（Convex Hull / Bounding Box）並命名加上 Godot 原生碰撞後綴 **`-colonly`**。
   - 統一匯出壓縮貼圖的 `.glb` 至 `godot_project/assets/models/`，並輸出 CSV 面數壓縮報告（可直接貼進畢專論文！）。
2. **一鍵批次執行指令範例**：
   ```bash
   blender --background --python tools/blender_ai_clean.py -- --input raw_models/props --output godot_project/assets/models/props --target_tris 3500 --add_collision
   ```

#### 自動化管線面數與貼圖預算表
| 資產類型 | 三角面目標（腳本自動壓縮） | 貼圖解析度 | Godot `visibility_range_end` |
| :--- | :---: | :---: | :---: |
| 小型道具（箱子、終端、鉤索點） | `1,500 ～ 4,000` | `512` ～ `1024` | `45m` |
| 模組化建築結構件（牆板、管線、橋） | `3,000 ～ 12,000` | `1024`（共用貼圖） | `160m` |
| 雜魚敵人（無人機、礦工、衛兵） | `8,000 ～ 15,000` | `1024` | `85m` |
| 主角艾利克 / Boss（工頭、瓦爾基麗） | `20,000 ～ 35,000` | `2048` | 常駐 / `120m` |
| 中庭核心塔（中央遠景地標） | `15,000 ～ 25,000` | `2048` | 永不剔除（`0`） |

### SOP-3：AI 自動綁骨與共用動作庫
1. 經過 `blender_ai_clean.py` 清理的 A-Pose 角色直接送進 **AccuRIG**（硬表面裝甲首選）或 **Mixamo** 一鍵自動綁骨。
2. 匯入 Godot 4 後，於 Import 面板套用 **`SkeletonProfileHumanoid`**。
3. 只準備一套標準動作庫（跑、滑行、跳、揮斧、射擊、盾反、受擊、死亡）匯入為 `AnimationLibrary`，透過 Retargeting 讓主角與所有人形敵人 100% 共用，無需為每隻 AI 模型重做動畫。

### SOP-4：AI 生成共用 Shader（視覺統一的魔法鑰匙）
由 AI Coding Agent 撰寫並維護 4 支核心 `.gdshader`，直接抹平所有 AI 3D 模型的風格差異：
1. **`sh_resonance_postprocess.gdshader`**：色差、暗角、空間折射扭曲與認知過載 Glitch（單一參數 `void_intensity` 控制）。
2. **`sh_pulse_scanner.gdshader`**：利用 Depth Texture 計算世界座標，從玩家向外擴散暗紫球形掃描波，高亮標示隱藏機關。
3. **`sh_hologram_rune.gdshader`**：Fresnel 邊緣發光＋掃描線＋噪點閃爍，套用於編碼法術、硬光盾與記憶殘影。
4. **`sh_snow_overlay_pbr.gdshader`**：依世界法線 `NORMAL.y` 自動為任何建築與岩石頂部覆蓋積雪與冷霜，讓不同 AI 模型瞬間融為一體。

### SOP-5：全 AI 開頭動畫管線（90～110 秒）
1. **分鏡關鍵格（20 張）**：依 `docs/02` 腳本，以鎖定風格模板批量生成 20 張 `16:9` 高質感靜圖，人類篩選出最連戲的版本。
2. **微動態圖生影片（I2V）**：每張靜圖交由 Veo / Kling / Runway 生成 `4～5 秒` 緩慢推鏡或暴雪微動片段（刻意避開劇烈角色動作以防 AI 變形）。
3. **腳本化／快速剪輯與轉碼**：配好 AI 旁白、低頻心跳與字幕後輸出母帶 `.mp4`，以 FFmpeg 轉為 Godot 原生支援的 `.ogv`：
   ```bash
   ffmpeg -i opening_master.mp4 -c:v libtheora -q:v 8 -c:a libvorbis -q:a 6 godot_project/assets/cinematics/opening_cinematic.ogv
   ```

### SOP-6：全 AI 雙軌音訊與無線電濾波自動化
1. **雙軌同步配樂**：用 Suno / Udio 以**相同 BPM（如 90 BPM）**生成「理性冷冽電子管弦」與「共鳴深淵低語合唱」兩軌，匯入 Godot `AudioStreamSynchronized` 隨認知頻率無縫交叉淡變。
2. **語音自動 Radio EQ 處理**：ElevenLabs 產出所有錄音與無線電語音後，直接用 FFmpeg 批次腳本自動套用「300Hz–3200Hz 戰術無線電帶通濾波＋壓縮＋微弱底噪」，一鍵消除 AI 語音機械感：
   ```bash
   ffmpeg -i raw_vo.wav -af "highpass=f=300,lowpass=f=3200,acompressor=threshold=-18dB:ratio=4,volume=1.2" godot_project/assets/audio/vo_processed.ogg
   ```

---

## 五、 專案目錄、命名規範與 Git 協作 SOP

### 1. 嚴格命名規則（方便 AI 代理準確檢索不迷路）
- 所有目錄與檔案一律使用 **`snake_case`**（嚴禁中文檔名與空白）。
- Godot 節點一律使用 **`PascalCase`**（如 `VoidCoreHurtbox`）。
- 資產前綴：`sm_`（靜態模型）、`sk_`（骨架模型）、`t_`（貼圖）、`m_`（材質）、`sh_`（Shader）、`sfx_` / `bgm_` / `vo_`（音訊）。
- 自動化輔助腳本統一集中於根目錄 `tools/`（如 `tools/blender_ai_clean.py`、`tools/audio_radio_eq.ps1`），不混入 `godot_project/` 匯出包。

### 2. Git 與 AI 協作流程
```text
main        ── 隨時可匯出展示的穩定版本
 └── dev    ── AI 與人類整合測試分支
      ├── feat/<system-name>   （AI 代理單一功能分支）
      ├── level/<zone-name>    （單一分區場景分支）
      └── asset/<batch-name>   （已清理之 .glb/.ogg 批次入庫）
```
- **每次交給 AI 改程式前先確認工作區乾淨**，一個任務一個 Commit（Conventional Commits），確保任何 AI 生成不如預期時都能一秒回退。
- **原始大型 AI 產出物（未減面 3D、原始 4K 圖、未壓縮影片母帶）不進 Git**，僅將清理後的最終 `.glb` / `.ogg` / `.ogv` 與文字檔同步至 GitHub。

---

## 六、 效能預算、QA 清單與畢專論文實證指南

### 1. 效能底線（RTX 3060 / 4060 Laptop，1080p 穩定 60 FPS）
| 指標 | 上限目標 | 自動化優化對策 |
| :--- | :---: | :--- |
| Frame Time | `<= 16.6 ms` | Godot Profiler 抓瓶頸，交 AI 最佳化熱點腳本／Shader |
| Draw Calls | `< 1,200` | AI 腳本將重複道具批次轉為 `MultiMeshInstance3D` |
| 畫面三角面 | `< 1,500,000` | Blender 批次減面腳本 + Godot `Generate LODs` + `visibility_range_end` |
| VRAM 佔用 | `< 3.5 GB` | 貼圖統一壓縮至 1K/2K + Godot VRAM Compressed |

### 2. 「全 AI 製作」如何轉化為高分畢業專題論文與答辯核心亮點？
以「**全 AI 驅動（AI-First）**」為畢專主題，最具評審說服力的不是「我用了幾個 AI 網站」，而是展現**工程化的治理能力與量化實證**。建議從第一個月開始自動留存以下 4 組數據寫入論文：
1. **AI 管線自動化前後對比**：展示 `blender_ai_clean.py` 批次優化前後的三角面數（如 `280k → 8.5k`）、VRAM 降低比例與 FPS 提升曲線。
2. **風格統一方法論實證**：展示「無 Style Bible 直接亂生」vs.「套用 Style Bible + 積雪共用 Shader + 體積霧」的實機畫面對比，證明如何解決 AI 資產拼貼感問題。
3. **純文字引擎 × AI 代理協作架構**：呈現 Godot 4 `.gd/.tscn/.tres` 規格驅動（Spec-Driven）開發流程與錯誤率控制數據。
4. **雙頻率零延遲技術實證**：展示 `Render Layers + Post-Process Shader + AudioStreamSynchronized` 切換耗時 `< 1ms` 的效能監測截圖。
