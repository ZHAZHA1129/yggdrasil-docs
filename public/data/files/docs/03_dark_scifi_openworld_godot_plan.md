# 03｜黑暗科幻美學 × 小型開放世界規劃 × Godot 4 技術總覽

> 本文件確立本作的**黑暗科幻（Dark Sci-Fi）視覺與空間指導方針**、**`600m × 600m` 小型開放世界分區結構**，以及 **Godot 4 (Forward+) 技術架構藍圖**。更細部的程式碼資料結構與關卡白模數據見 [`04_system_and_level_design_spec.md`](./04_system_and_level_design_spec.md)；完整 AI 製作步驟與 Prompt 模板見 [`06_production_pipeline_and_sop.md`](./06_production_pipeline_and_sop.md)。

---

## 一、 黑暗科幻 × 北歐克蘇魯美學定調

參考氛圍：**《Blame!》巨構壓迫感 × 《Returnal》外星克蘇魯異象 × 《Control》粗獷主義超自然 × 《死亡空間》工業戰術外骨骼**。

### 1. 雙頻率視覺語言對照表

| 視覺維度 | 高理性側（High Lucidity：黑暗科幻） | 高共鳴側（High Resonance：深淵克蘇魯） |
| :--- | :--- | :--- |
| **主色票（HEX）** | 曜石黑 `#0B0E14`、冷鈦灰 `#2C3440`、暴雪白 `#DCE6F2`、**冰藍全息 `#38E8FF`** | 深空紫黑 `#0A0612`、血鏽暗紅 `#7A1C2B`、**星界異紫 `#B347FF`**、故障青紅偏色 |
| **建築與環境語彙** | 粗獷主義黑色巨型單體結構、低溫液態管線、冷光格柵、冰封軌道電梯、幾何警告全息牌。 | 穿透合金壁面的巨型發光生物神經根系、懸浮黑色非歐幾里得幾何多面體、反重力碎冰與空間裂縫。 |
| **盧恩魔法表現** | **硬光全息代碼（Hard-Light Runes）**——如高精度雷射陣列與幾何介面在空中展開。 | 扭曲滲光的浮空象形符號、畫面邊緣噪點撕裂、空間熱折射（Heat Distortion）。 |
| **主角造型策略** | 黑色北歐戰術外骨骼＋全覆式單眼藍光頭盔面罩；左臂為外露金屬骨架與冰藍管線的抑振義肢。 | 左臂義肢護甲自動彈開，展開暗星光束利刃與三層反向旋轉的浮動幾何環。 |
| **燈光與大氣** | 低溫冷藍體積霧（Volumetric Fog）、高對比頂光、飄雪粒子與強 Rim Light（輪廓光）。 | 體積霧轉為深紫紅、局部點光源閃爍、暗星漂浮微粒向上反重力飄昇。 |

> [!TIP]
> **全 AI 製作的視覺藏拙優勢**：
> 1. **零臉部恐怖谷**：主角與所有敵人皆採全覆面罩、機械體或畸變造型，徹底省去高成本臉部綁定（Facial Rig）與對口型工程。
> 2. **暗調體積霧＋局部自發光**：在暴雪黑暗科幻打光下，AI 生成的 3D 模型只要統一粗糙度（Roughness）與自發光遮罩（Emission），即可呈現極高一致性的 3A 氛圍。

---

## 二、 小型開放世界（Open-Zone）空間與地標規劃

採用 **`600m × 600m` 高密度立體箱庭**（MVP 版可先開放南區＋西區約 `400m × 400m`，並保留中央巨塔與東／北區遠景輪廓），確保玩家徒步 3～4 分鐘、搭配外骨骼滑行與磁力鉤索 1 分鐘內即可跨區，**每 30 秒視野內必有一個視覺奇觀或互動點**。

### 1. 五區空間拓撲與動線設計

```mermaid
flowchart TD
    Core["【中央 / 終戰區】中庭核心塔 MIDGARD-CORE<br/>高度 220m 全圖最高地標｜初期被三道全息協議鎖封鎖"]

    North["【北區】冰封神殿遺蹟<br/>座標中心 (0, -210)<br/>主題：神話真相、壁畫掃描、殘響瓦爾基麗初遇"]
    West["【西區】7 號超導開採深坑<br/>座標中心 (-190, 20)<br/>主題：垂直礦坑、霜髓管線、Boss 畸變重裝工頭"]
    East["【東區】認知抑振信標陣列<br/>座標中心 (+190, 20)<br/>主題：高空斷橋與鉤索塔群、濾音塔真相、高階符文"]
    South["【南區 / 起點】下層維護港<br/>座標中心 (0, +220)<br/>主題：開頭動畫交接點、教學區、安全據點與同步站"]

    South <-->|"主幹道 / 裝甲雪橋"| West
    South <-->|"高空維修管線"| East
    West <-->|"地下巨樹神經捷徑（需高共鳴開啟）"| North
    East <-->|"高空磁軌滑索（修復供電後開啟）"| North
    West -.->|"解除協議鎖 #1"| Core
    East -.->|"解除協議鎖 #2"| Core
    North -.->|"解除協議鎖 #3"| Core
```

### 2. 地標視線引導法則（Sightlines & Landmarks）
為了取消繁雜的滿屏問號與小地圖，世界空間嚴格遵守 **「三層視覺導航」**：
1. **宏觀地標（距離 200m+）**：中央「中庭核心塔」直貫暴雪天際，塔身纏繞三道巨型冰藍光環（對應西／東／北三道協議鎖，每解開一區就熄滅一道光環，給予玩家極強的空間成就回饋）。
2. **中觀地標（距離 50～200m）**：
   - 西區：巨大的黑色垂直鑽井架與溢洩冰藍霧氣的深坑裂口。
   - 東區：三座閃爍紅白警示光、發出嗡鳴的高聳黑色抑振尖塔。
   - 北區：傾斜半埋於冰川中的古代巨型環狀神殿拱門。
3. **微觀引導（距離 5～50m）**：地面冷藍導光纜線（科技動線）、發光橘色鉤索錨點（垂直動線）、高共鳴才可見的暗紫發光神經脈絡（深淵解謎動線）。

---

## 三、 Godot 4 技術架構設計

### 1. 引擎與核心設定（已對齊 `godot_project/project.godot`）
- **引擎版本**：Godot 4.3+，渲染管線選用 **Forward+**（完整支援 Volumetric Fog、SDFGI、Screen-Space Reflections、Glow 與自訂螢幕後製 Shader）。
- **解析度與抗鋸齒**：基準 1920×1080、MSAA 3D `2x`（可視硬體降級或改搭 FSR2/TAA 縮放）。
- **推薦免費開源插件**：
  - **`Phantom Camera`**：處理第三人稱探索相機、Boss 鎖定視角、過場運鏡與打擊震屏。
  - **`Terrain3D`**（選配，或改用 Blender 模組化地塊 `.glb`）：雕刻雪原與深坑地形並支援多層 PBR 混刷。
  - **`LimboAI`**（選配，或純 GDScript 輕量狀態機）：管理主角與 Boss 的狀態機／行為樹。

### 2. 核心創新機制「認知頻率」的低成本高效實作
不需要建立兩張獨立場景！透過 **Render Layers + Post-Process Shader + AudioServer 雙軌同步** 即可達成零載入延遲的無縫世界切換：

```mermaid
flowchart LR
    Mgr["ResonanceManager<br/>(Autoload 單例)"] -->|1. 變更 Camera3D cull_mask| Cam["渲染圖層切換<br/>Layer 1 常駐<br/>Layer 2 高理性<br/>Layer 3 高共鳴"]
    Mgr -->|2. Tween Shader Uniform| VFX["全螢幕後製 Shader<br/>色差 / 空間扭曲 / 噪點 / 脈衝掃描波"]
    Mgr -->|3. 平滑內插 WorldEnvironment| Env["大氣與霧氣切換<br/>冷藍暴雪 <-> 暗紫異象"]
    Mgr -->|4. 控制 AudioStreamSynchronized| Aud["雙軌音訊與濾波<br/>電子管弦 <-> 深淵低語合唱 + LowPass"]
    Mgr -->|5. 廣播 Signal| Obj["互動機關 & 敵人真核<br/>resonance_mode_changed(is_void)"]
```

- **物理碰撞同步**：放在 `Layer 3`（僅高共鳴可見）的隱藏橋梁或可擊碎深淵結晶，透過監聽 `ResonanceManager.resonance_mode_changed` 同步開關 `CollisionShape3D.disabled` 與 `Hurtbox` 狀態，確保「看不見時不能誤觸、看見時即可互動或攻擊」。

### 3. Godot 專案模組架構與檔案佈局規範

```text
godot_project/
├── project.godot
├── assets/
│   ├── models/        # 經 Blender 減面與原點修正的 .glb（modular/, props/, characters/, enemies/）
│   ├── textures/      # PBR 貼圖（albedo, normal, roughness, emission）
│   ├── audio/         # BGM 雙軌、SFX、無線電語音、低語底噪
│   └── cinematics/    # 開頭動畫影片檔（.ogv）與字幕檔（.json）
├── resources/         # Godot .tres 自訂資料檔（武器、盧恩法術、錄音檔、升級項目）
├── shaders/           # 雙頻率後製、脈衝掃描波、全息盧恩、深淵溶解、積雪覆蓋
├── scenes/
│   ├── core/          # GameManager、Main（入口場景與載入切換）
│   ├── player/        # Player.tscn、武器與義肢掛載點、相機系統
│   ├── enemies/       # 各雜魚與 Boss 場景（繼承自 EnemyBase.tscn）
│   ├── world/         # OpenWorldMain.tscn + 五區獨立子場景（Zone_South/West/East/North/Core）
│   ├── interactables/ # 霜髓同步站、鉤索錨點、雙頻率門鎖、記憶殘影、錄音拾取物
│   └── ui/            # Diegetic HUD、全息羅盤、錄音解碼器、主選單與暫停選單
└── scripts/
    ├── autoload/      # EventBus.gd, ResonanceManager.gd, SaveManager.gd, AudioManager.gd
    ├── core/          # 狀態機基底 StateMachine.gd / State.gd、Resource 定義類別
    ├── player/        # 移動、鉤索、認知頻率脈衝控制
    ├── combat/        # 四流派控制器、Hitbox/Hurtbox、盧恩編譯器
    ├── enemies/       # 敵人 AI 狀態機與 Boss 階段控制
    └── world/         # 區域喚醒（ZoneStreamer）、解謎機關腳本
```

### 4. 開放世界效能優化四大鐵律
1. **模組化組件＋`MultiMeshInstance3D`**：用 15～20 個高質感黑暗科幻結構件（牆板、管道、立柱、斜撐）拼裝巨構建築；所有碎冰、纜柱、雪松皆以 `MultiMeshInstance3D` 批次合批渲染。
2. **自動 LOD 與距離剔除**：所有中大型 `.glb` 匯入時勾選 `Generate LODs`，並設定 `visibility_range_end`（小道具 `45m`、中型建築 `150m`、中央核心塔常駐可見）。
3. **分區邏輯喚醒（Zone Activation）**：五個區域拆成獨立子場景，僅當玩家進入距離半徑（或觸發區 `Area3D`）時才啟動該區敵人 AI 與細部粒子，遠方區域只保留靜態外殼與地標發光。
4. **Shader 與貼圖預算**：共用 Master Material（如 `M_DarkSciFi_Metal`、`M_Void_Organic`），避免為每個 AI 模型各自生成重複材質與 4K 貼圖（中小道具統一壓縮為 1K，主角與 Boss 2K）。

---

## 四、 全 AI 製作下的彈性分工與四階段里程碑（6～9 個月畢專週期）

本專案**整體由 AI 代理與生成工具鏈執行製作**，人類角色定位為 **「創意總監、規格撰寫者、抽卡篩選官與實機試玩驗收者」**，因此即便是 1～2 人也能指揮 AI 跑完完整管線：

| 人類團隊規模 | 人類總監職責切分（指揮各自對應的 AI 工具鏈） | 建議製作範圍 |
| :--- | :--- | :--- |
| **1～2 人（精實 AI 總監模式）** | 1. **技術與關卡總監**：撰寫規格指揮 AI Coding Agent 產出 Godot 程式／Shader／白模，負責實機整合與盲測驗收。<br/>2. **視聽與資產總監**：維護風格聖經、指揮 AI 生圖／生 3D／開頭動畫與配樂配音，執行 Blender 自動清理腳本並做品味把關。 | 專注打磨 **P0 MVP**：南區據點＋西區深坑＋遠景核心塔，3 流派＋工頭 Boss 完整體驗。 |
| **3～4 人（多線 AI 導演戰隊）** | 1. **系統與戰鬥 AI 導演**（驅動 AI 產出移動／四流派／Boss 狀態機）<br/>2. **世界與敘事 AI 導演**（驅動 AI 產出五區白模、雙頻解謎與劇本資源）<br/>3. **3D 與動作 AI 管線導演**（驅動 AI 3D、Blender 自動減面腳本與 AccuRIG 動作庫）<br/>4. **視聽與開頭動畫導演**（驅動開頭動畫 I2V、雙軌配樂、無線電語音與打光氛圍） | 達成 **P1 標準版**（四區探索＋瓦爾基麗遭遇戰＋完整 6 招編碼流），視餘裕衝刺 P2 終戰。 |

### 四階段總體里程碑
1. **Phase 1：AI 生成白模與核心手感驗證（第 1～2 月）** — 由 AI Coding Agent 建立 `Gym_01~03` 與南區／西區 `Greybox` 白模、移動＋鉤索、雙圖層切換 Shader、鍛鐵／霜彈原型，人類實機驗收手感。
2. **Phase 2：風格聖經鎖定與全自動管線貫通（第 3～4 月）** — 完成 AI 風格聖經、建立 `tools/blender_ai_clean.py` 無頭減面腳本、跑通 AccuRIG 綁骨與 Beauty Corner 驗證、剪輯 90 秒 AI 開頭動畫初版。
3. **Phase 3：開放世界資產替換與 Boss 實裝（第 5～7 月）** — 批次將清理後的黑暗科幻 `.glb` 導入場景、由 AI 補齊雙頻解謎／記憶殘影／雙頻錄音、完成工頭 Boss 兩階段戰（與 P1 區域擴充）。
4. **Phase 4：盲測迭代、效能壓測與畢專論文實證（第 8～9 月）** — 根據盲測回饋交由 AI 快速調參、穩定 1080p 60 FPS，並將「全 AI 驅動遊戲開發管線」的量化數據整理為畢專論文核心章節。
