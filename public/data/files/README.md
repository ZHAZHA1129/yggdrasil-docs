# 骸樹低語：盧恩協議（*Yggdrasil: The Severed Protocol*）

> **北歐克蘇魯 × 黑暗科幻魔導科技 × 高密度小型開放世界 3D 劇情動作遊戲**  
> **開發引擎**：Godot 4.3+ (Forward+) ｜ **製作模式**：100% 全程 AI 驅動製作（AI Agents × 生成式工具鏈 × 自動化腳本） ｜ **性質**：畢業專題專案

---

## 核心概念（High Concept）

> **「諸神黃昏不是一場戰爭，而是一次宇宙級的『斷網封鎖』。」**  
> 三百年前，諸神為了隔絕透過世界樹湧入的古神資訊汙染，啟動永凍封鎖並將自己冰封在巨樹體內。三百年後，人類開採神樹樹液「超導霜髓」建立了冷峻壓迫的黑暗科幻巨構城邦，卻不知每一次開採與運轉，都在重新接通當年諸神拼死封鎖的深淵訊號。

### 專案四大特色
1. **黑暗科幻 × 北歐克蘇魯美學**：粗獷主義巨構建築、硬光全息盧恩代碼、全覆式戰術外骨骼（天然避開 AI 臉部恐怖谷）與非歐幾里得深淵異象的強烈對比。
2. **核心創新機制——「認知頻率（Lucidity / Resonance）」**：翻轉傳統克蘇魯理智值設計，將理性與深淵共鳴化為 `0～100` 可主動調諧的雙面系統，同時串聯**四大流派散熱戰鬥、雙圖層環境解謎與記憶殘影／雙頻錄音探索**。
3. **高密度小型開放世界（約 `600m × 600m`）**：以中央直貫暴雪天際的「中庭核心塔（MIDGARD-CORE）」作為全局自然地標，結合外骨骼滑行、磁力鉤索與自由探索順序，實現「開頭動畫交代背景 → 後續邊遊玩邊揭露世界真相」的沉浸式敘事。
4. **Godot 4 × 100% 全程 AI 驅動管線（AI-First Production）**：充分發揮 Godot 4「全純文字專案（`.gd` / `.tscn` / `.tres` / `.gdshader`）」天然適配 AI Coding Agent 的優勢，結合 Blender Python 無頭批次減面腳本、AI 2D/3D/影片/音訊工具鏈與人類總監把關機制，讓小團隊以極低人力完成高完成度 3D 畢專作品。

---

## 完整企劃、設計與製作文件導覽

所有核心企劃、系統規格、設計流程與 AI 製作 SOP 皆收錄於 [`docs/`](./docs/) 目錄下：

| 編號與文件 | 定位 | 核心內容 |
| :--- | :--- | :--- |
| [`docs/01_game_design_document.md`](./docs/01_game_design_document.md) | **核心遊戲企劃書 (GDD)** | 高概念與三大設計支柱、單一線性世界觀、三方勢力、認知頻率 `0～100` 數值表、四大戰鬥流派＋6 招雙符文合成矩陣、敵人／Boss 生態、Diegetic UI 與 P0/P1/P2 MVP 範圍定案。 |
| [`docs/02_story_and_narrative_design.md`](./docs/02_story_and_narrative_design.md) | **劇情與敘事設計書** | 完整因果邏輯鏈、角色設定與語氣指南、90～110 秒開頭動畫分鏡腳本、五大前後呼應伏筆矩陣、雙頻錄音檔與記憶殘影實作劇本、15～20 分鐘 Demo 實機節奏。 |
| [`docs/03_dark_scifi_openworld_godot_plan.md`](./docs/03_dark_scifi_openworld_godot_plan.md) | **美術定調 × 開放世界 × 技術藍圖** | 黑暗科幻雙頻色票（HEX）與視覺語彙、五區空間拓撲與三層視線導航設計、Godot 4 (Forward+) 渲染圖層／優化策略、1～4 人彈性分工與四階段總體里程碑。 |
| [`docs/04_system_and_level_design_spec.md`](./docs/04_system_and_level_design_spec.md) | **系統架構與關卡白模規格書** | Autoload 與 EventBus 信號設計、玩家移動／戰鬥雙狀態機、手感黃金常數、鍵鼠／手把 InputMap、Godot `Resource` 資料類別、世界尺度規範（Metrics）、五區白模配置表與打擊感調校表。 |
| [`docs/05_design_workflow_and_process.md`](./docs/05_design_workflow_and_process.md) | **全 AI 協作設計流程書 (AI-First Design)** | 人類總監 vs. AI 代理權責邊界、Spec-as-Prompt 六階段設計閉環、五大 AI 防翻車設計原則、AI 白模關卡七步流程、盲測試玩指標與防範圍膨脹 ADR 模板。 |
| [`docs/06_production_pipeline_and_sop.md`](./docs/06_production_pipeline_and_sop.md) | **全 AI 驅動製作管線與自動化 SOP** | 全 AI 製作總架構與工具鏈分工矩陣、AI 風格聖經與 Prompt 模板、六大自動化 SOP（AI 寫碼規範、Blender Python 無頭批次減面腳本、AccuRIG 綁骨、4 支共用 Shader、AI 開頭動畫轉碼、雙軌同步音訊＋FFmpeg Radio EQ）、效能預算與畢專論文實證指南。 |
| [`docs/07_art_character_monster_scene_blueprint.md`](./docs/07_art_character_monster_scene_blueprint.md) | **角色（主／配／路人）、怪物與場景製作藍圖** | 主角艾利克、配角群與安全區極簡路人製作規格、4 種雜魚與 3 隻 Boss 視覺／行為／面數／骨架藍圖、五區燈光氛圍與 20 件模組化 Kitbash 資產清單。 |
| [`docs/08_combat_stats_progression_and_judgement_spec.md`](./docs/08_combat_stats_progression_and_judgement_spec.md) | **核心迴圈、攻擊、加點、血量與判定系統規格** | 鎖定 PC 目標平台與「玩家每 10 秒在做什麼」微／中／大迴圈、防塞爆範圍控制（Cut List）、四流派攻擊幀數據表、角色怪物血量／架勢傷害公式、3 分支外骨骼加點樹與 Hitbox/Hurtbox 完整判定流程圖。 |
| [`docs/09_ui_vfx_weather_audio_and_core_tools_spec.md`](./docs/09_ui_vfx_weather_audio_and_core_tools_spec.md) | **UI 小地圖、特效、天氣時間、音訊與程式工具藍圖** | Diegetic HUD 與零攝影機開銷全息戰術小地圖、全 `GPUParticles3D`/Shader 特效表、極夜四段氛圍與三級暴雪狀態機、AudioServer 五匯流排＋雙軌 BGM／SFX／環境音／無線電語音佇列、移動物理、10 層碰撞表、原子寫入 JSON 存檔與 `F1` 除錯工具箱。 |

---

## 專案目錄結構

```text
yggdrasil-severed-protocol/
├── docs/                                         # 完整企劃、規格、設計流程與 AI 製作 SOP
│   ├── 01_game_design_document.md
│   ├── 02_story_and_narrative_design.md
│   ├── 03_dark_scifi_openworld_godot_plan.md
│   ├── 04_system_and_level_design_spec.md
│   ├── 05_design_workflow_and_process.md
│   ├── 06_production_pipeline_and_sop.md
│   ├── 07_art_character_monster_scene_blueprint.md
│   ├── 08_combat_stats_progression_and_judgement_spec.md
│   └── 09_ui_vfx_weather_audio_and_core_tools_spec.md
├── tools/                                        # AI 撰寫之自動化管線腳本（Blender 無頭減面、FFmpeg 濾波轉碼）
├── godot_project/                                # Godot 4 純文字專案本體（可直接由 AI Agent 驅動組裝）
│   ├── project.godot                             # Godot 4.3 Forward+ 專案設定與雙頻渲染圖層
│   ├── scenes/                                   # 角色、敵人、開放世界分區、測試場與 UI 場景
│   ├── scripts/                                  # GDScript 模組（Autoload、移動、戰鬥狀態機、認知頻率）
│   ├── shaders/                                  # 雙層視角後製、脈衝掃描波、全息盧恩與積雪 Shader
│   ├── resources/                                # 武器、盧恩法術、雙頻錄音等 Godot Resource (.tres)
│   └── assets/                                   # AI 生成並經 Blender 清理之 3D 模型、貼圖、音訊與開頭動畫
├── .gitignore
└── README.md
```

---

## 開發狀態檢核表

- [x] 核心世界觀、劇情因果鏈、五大伏筆與雙頻錄音／殘影劇本定案
- [x] 開頭動畫分鏡腳本設計（90～110 秒）
- [x] 黑暗科幻視覺定調、600m×600m 小型開放世界分區與 Godot 4 技術藍圖
- [x] 系統架構、狀態機、資料結構與五區關卡白模詳細規格書（`docs/04`）
- [x] 遊戲設計流程規範書與盲測試玩指標確立（`docs/05`）
- [x] AI 風格聖經、Prompt 模板與六大製作／協作 SOP 確立（`docs/06`）
- [x] 角色（主／配／路人）、怪物／Boss、場景 20 件模組化製作藍圖定案（`docs/07`）
- [x] 每 10 秒核心迴圈、防塞爆 Cut List、攻擊幀數據、血量公式、加點樹與判定流程定案（`docs/08`）
- [x] UI 與全息小地圖、VFX、極夜天氣系統、音訊架構與移動／碰撞／存檔／除錯工具規格定案（`docs/09`）
- [ ] Phase 1：Godot 4 三大 Gym 測試場與南區／西區白模原型（移動／鉤索／認知頻率雙圖層切換／基礎戰鬥）
- [ ] Phase 2：Beauty Corner 風格驗證、開頭動畫初版與 AI 3D 資產管線導入
- [ ] Phase 3：小型開放世界實裝、工頭 Boss 兩階段戰與完整 P0 MVP 閉環
- [ ] Phase 4：盲測平衡調校、60 FPS 效能最佳化與畢專答辯包裝
