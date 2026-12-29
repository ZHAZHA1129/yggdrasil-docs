# 04｜系統架構與關卡白模詳細規格書（System & Level Design Spec）

> 本文件將 [`01_game_design_document.md`](./01_game_design_document.md) 與 [`03_dark_scifi_openworld_godot_plan.md`](./03_dark_scifi_openworld_godot_plan.md) 的概念落地為**「Spec-as-Prompt」級別的工程與關卡白模規格書**——專為 **AI Coding Agent 直接生成 Godot 純文字檔（`.gd` / `.tscn` / `.tres` / `.gdshader`）** 而設計，涵蓋 Autoload 架構、狀態機、InputMap、`Resource` 類別、尺度規範（Metrics）、五區白模配置與打擊感調校表。

---

## 一、 Godot 4 核心系統架構（AI-Safe 微模組與信號總線）

為了讓 **AI 程式代理** 能高精準度撰寫與維護程式碼（避免單一巨型腳本產生幻覺或互相覆蓋），所有腳本嚴格遵守 **單檔 `<= 250 行`、強制靜態型別、Autoload 單例 + EventBus 信號解耦** 原則：

| Autoload 名稱 | 腳本路徑 | 核心職責 | 主要公開信號 / 方法 |
| :--- | :--- | :--- | :--- |
| **`EventBus`** | `res://scripts/autoload/event_bus.gd` | 全域跨系統事件匯流排（解耦 UI、任務、成就、過場）。 | `signal player_hp_changed(cur, max)`<br/>`signal protocol_lock_released(zone_id)`<br/>`signal audio_log_collected(log_id)`<br/>`signal boss_phase_changed(boss_id, phase)` |
| **`ResonanceManager`** | `res://scripts/autoload/resonance_manager.gd` | 管理認知頻率數值（0～100）、高理性／高共鳴圖層切換、共鳴脈衝掃描、過載處罰與冷卻。 | `signal resonance_changed(value: float)`<br/>`signal mode_changed(is_void_mode: bool)`<br/>`signal pulse_triggered(origin: Vector3, radius: float)`<br/>`signal overload_triggered()`<br/>`func add_resonance(delta: float)` / `func toggle_mode()` |
| **`AudioManager`** | `res://scripts/autoload/audio_manager.gd` | 控制 `AudioStreamSynchronized` 雙軌 BGM 淡入淡出、AudioServer LowPass 濾波、無線電語音佇列與 3D SFX 物件池。 | `func set_bgm_void_blend(ratio: float)`<br/>`func play_radio_dialogue(log_res: AudioLogData, is_void: bool)`<br/>`func play_sfx_3d(stream, pos: Vector3)` |
| **`SaveManager`** | `res://scripts/autoload/save_manager.gd` | 讀寫 JSON／`.tres` 存檔（霜髓同步站位置、已解鎖協議鎖、升級項目、已收集錄音與殘影）。 | `func save_game(slot: int)`<br/>`func load_game(slot: int)`<br/>`func unlock_sync_station(station_id: String)` |

---

## 二、 玩家控制與雙層狀態機（FSM）規格

主角採用 **「移動狀態機（Locomotion FSM）＋ 戰鬥流派控制器（Combat Controller）」分離架構**，讓玩家在跑動、跳躍或鉤索結束瞬間都能流暢銜接攻擊與切頻。

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Move : 方向鍵輸入
    Move --> Idle : 速度歸零
    Move --> BoostSlide : 短按閃避 / 滑行 (消耗耐力)
    BoostSlide --> Move : 滑行結束
    Idle --> Jump : 跳躍鍵
    Move --> Jump : 跳躍鍵
    Jump --> Fall : 垂直速度 < 0
    Fall --> Idle : is_on_floor()
    Idle --> GrappleTravel : 命中有效鉤索錨點
    Move --> GrappleTravel : 命中有效鉤索錨點
    Fall --> GrappleTravel : 空中命中錨點
    GrappleTravel --> Fall : 抵達錨點或主動斷鉤 (附帶上躍動量)
    Idle --> Attack : 輕/重攻擊或施法
    Move --> Attack : 輕/重攻擊或施法
    Attack --> Idle : 動畫結束 / 取消窗口
    Attack --> BoostSlide : 閃避取消 (Dodge Cancel)
    Idle --> ParryGuard : 鍛鐵流格擋鍵
    ParryGuard --> Riposte : 0.22s 完美盾反成功 (共鳴 -18)
    Riposte --> Idle
    Idle --> HitStun : 受擊 / 認知過載
    HitStun --> Idle : 硬直結束
    HitStun --> Dead : HP <= 0
```

### 手感黃金參數（Action Feel Constants）
| 參數名稱 | 建議初值 | 設計目的 |
| :--- | :---: | :--- |
| **土狼時間（Coyote Time）** | `0.12 s` | 離開平台邊緣瞬間仍可起跳，大幅改善立體高空跳台容錯。 |
| **輸入緩衝（Input Buffer）** | `0.18 s` | 攻擊／跳躍／閃避前提前按鍵不會吃鍵，連段手感爽快。 |
| **完美盾反窗口（Parry Window）** | `0.22 s` | 兼顧成就感與可及性，成功時觸發頓幀＋共鳴降溫 `-18`。 |
| **閃避無敵幀（I-Frames）** | `0.28 s` | 噴射閃避前半段免疫傷害，方便穿過 Boss 橫掃。 |
| **鉤索最遠鎖定距離** | `24.0 m` | 配合開放世界塔群與礦坑高低差，確保垂直立體穿梭流暢。 |
| **共鳴脈衝掃描半徑／冷卻** | `35.0 m` / `6.0 s` | 讓玩家探索時能大範圍揭露周圍隱藏線路、殘影與收集品。 |

---

## 三、 InputMap 標準按鍵配置（鍵鼠 × 手把）

可直接於 `godot_project/project.godot` 的 `[input]` 區塊中建立以下 Action 名稱：

| Action 名稱 | 鍵鼠配置 | 手把配置（Xbox 佈局） | 功能說明 |
| :--- | :--- | :--- | :--- |
| `move_forward / back / left / right` | `W / S / A / D` | 左類比搖桿 | 角色移動 |
| `jump` | `Space` | `A` | 跳躍 / 鉤索脫離上躍 |
| `dodge_slide` | `Shift` | `B` | 外骨骼噴射閃避 / 長按滑行 |
| `attack_light` | `滑鼠左鍵` | `X` | 輕攻擊（鍛鐵斧砍 / 霜彈射擊 / 低語光刃） |
| `attack_heavy` | `滑鼠右鍵` | `Y` | 重擊蓄力 / 霜彈精準瞄準 / 鍛鐵硬光盾反 |
| `grapple_hook` | `F` | `RB` | 朝鎖定錨點或標記敵人發射磁力鉤索 |
| `toggle_resonance` | `Tab` 或 `Q` | `LB` | **短按**：切換高理性／高共鳴視角；**長按 0.4s**：發動共鳴脈衝掃描 |
| `stance_iron / rime / void` | `1 / 2 / 4`（或滾輪） | 十字鍵 `左 / 上 / 右` | 即時切換鍛鐵／霜彈／低語流 |
| `rune_cast_hold` | `3` 或按住 `E` | 按住 `LT` | 進入**編碼流**施法態，隨後雙擊符文鍵（`Q/E/R` 或 `X/Y/B`）合成 6 招法術 |
| `lock_on` | `滑鼠中鍵` | 按下右搖桿 (`R3`) | 鎖定敵人／切換真核弱點目標 |
| `interact` | `E`（非施法態） | `X`（近距離優先） | 啟動同步站、拾取錄音檔、開啟協議鎖 |

---

## 四、 核心 Godot `Resource` 資料結構規格

所有數值與文本資料皆繼承自 Godot `Resource`，存為 `.tres`（或匯出 JSON），方便企劃在不改程式碼的情況下熱調整平衡與劇本：

### 1. `RuneSpellData.gd`（編碼流法術資源）
```gdscript
class_name RuneSpellData
extends Resource

enum RuneType { ISA, THURISAZ, ANSUZ }

@export var spell_id: StringName
@export var display_name: String
@export var combo_first: RuneType
@export var combo_second: RuneType
@export var ichor_cost: float = 25.0
@export var resonance_gain: float = 14.0
@export var damage: float = 45.0
@export var cooldown: float = 3.0
@export var effect_scene: PackedScene
@export var sfx_cast: AudioStream
```

### 2. `AudioLogData.gd`（雙頻錄音檔資源）
```gdscript
class_name AudioLogData
extends Resource

@export var log_id: StringName
@export var title: String
@export var zone_id: StringName
@export var speaker_name: String
@export_multiline var transcript_lucid: String     # 高理性（雜訊版）文本
@export_multiline var transcript_void: String      # 高共鳴（真相解碼版）文本
@export var audio_lucid: AudioStream               # 帶雜訊之語音檔
@export var audio_void: AudioStream                # 清晰真相之語音檔
@export var required_resonance: float = 70.0       # 解碼門檻
```

### 3. `EnemyStatsData.gd`（敵人與雙頻弱點資源）
```gdscript
class_name EnemyStatsData
extends Resource

@export var enemy_id: StringName
@export var max_hp: float = 120.0
@export var posture_max: float = 80.0              # 架勢條（盾反歸零觸發處決）
@export var move_speed: float = 4.2
@export var ichor_drop: int = 35
@export var lucid_damage_multiplier: float = 1.0   # 高理性物理承傷倍率（異象怪設為 0.3）
@export var void_core_multiplier: float = 2.5      # 高共鳴擊中真核暴擊倍率
@export var has_void_core: bool = true
```

---

## 五、 開放世界尺度規範（Metrics）與五區白模規格

### 1. 世界與建築統一尺度表（Greybox 鐵律）
所有白模（CSGBox3D）與未來 Blender 匯入的模組化組件，**嚴格採用 `1 Godot Unit = 1 公尺`**：

| 項目 | 標準尺度（公尺） | 備註 |
| :--- | :---: | :--- |
| 主角碰撞膠囊（高 × 半徑） | `1.85m × 0.38m` | 確保所有門洞與掩體有正確比例參照 |
| 一般通道最小淨寬 | `4.0m` | 預留第三人稱攝影機與近戰閃避空間，避免卡鏡頭 |
| 標準科幻氣密門（寬 × 高） | `2.8m × 3.2m` | 視覺宏大且確保重甲敵人可通過 |
| 一般台階／可攀爬掩體高 | `0.9m ～ 1.4m` | 單次跳躍可輕鬆越過 |
| 鉤索高台垂直間距 | `8.0m ～ 16.0m` | 符合最遠 `24m` 斜向鉤索半徑 |
| 一般小遭遇戰場地直徑 | `14m ～ 18m` | 容納 2～4 名敵人與閃避走位 |
| Boss 競技場直徑 × 挑高 | `36m ～ 44m × 18m+` | 容納鉤索拉扯、遠程彈幕與巨型視覺壓迫 |

### 2. 五區白模配置與關鍵互動設計表

| 區域 | 中心座標 `(X, Z)` 與高程範圍 | 核心地形與視覺地標 | 雙頻率謎題／機關設計 | 配置敵人與同步站 |
| :--- | :--- | :--- | :--- | :--- |
| **南區：下層維護港**<br/>*(P0 MVP 必做)* | `(0, +220)`<br/>高程 `0m ～ +18m` | 封閉式巨構檢修通道 → 豁然開朗的暴雪懸崖平台（正對中央核心塔）。 | **教學謎題**：焊死的氣密閘門（高理性無電源）→ 切高共鳴看見發光神經迴路連線至 2 個隱藏節點，以盧恩或射擊激活開門。 | • 同步站 `#1 維護港樞紐`<br/>• 2 隻維護無人機、2 名畸變礦工<br/>• 錄音檔 `LOG_01`、殘影 `ECHO_S01` |
| **西區：7 號超導開採深坑**<br/>*(P0 MVP 必做)* | `(-190, +20)`<br/>高程 `-35m ～ +15m` | 環形向下開鑿的巨型三層垂直礦坑、懸空輸送管與底層霜髓抽汲大廳（Boss 場）。 | **結晶障壁與共鳴橋**：通往芙蕾雅實驗室的斷橋在高理性下為深淵；切高共鳴顯現凝結的星界神經橋梁；入口封鎖結晶需用**低語流**擊碎。 | • 同步站 `#2 坑口平台`、`#3 底層前廳`<br/>• 畸變礦工 ×6、無人機 ×3<br/>• **Boss：畸變重裝工頭赫爾穆特**<br/>• **協議鎖 #1**、殘影 `ECHO_W01` |
| **東區：認知抑振信標陣列**<br/>*(P1 標準版)* | `(+190, +20)`<br/>高程 `+10m ～ +55m` | 暴雪峽谷上三座高聳黑色尖塔與斷裂磁軌橋，主打立體磁力鉤索移動。 | **雙頻斷電解謎**：每座信標塔會強制壓制玩家共鳴值；需靠鉤索攀爬至高處切斷輔助冷卻栓，解除壓制後再切高共鳴擊毀塔內隱藏核心。 | • 同步站 `#4 峽谷斷橋`<br/>• 抑振重甲衛兵 ×4、無人機 ×4<br/>• **協議鎖 #2**、殘影 `ECHO_E01` |
| **北區：冰封神殿遺蹟**<br/>*(P1 標準版)* | `(0, -210)`<br/>高程 `+20m ～ +45m` | 半埋冰川的古代阿薩神族環狀巨構祭壇與長廊壁畫廳。 | **壁畫真跡掃描謎題**：對三幅被議會全息覆蓋的壁畫施放共鳴脈衝，依諸神自我封印的正確時序啟動盧恩柱，開啟內殿。 | • 同步站 `#5 神殿外廊`<br/>• 星界縫合體 ×3、重甲衛兵 ×2<br/>• **Boss：殘響瓦爾基麗**<br/>• **協議鎖 #3**、殘影 `ECHO_N01` |
| **中央：中庭核心塔**<br/>*(P0 遠景地標／P2 可進入)* | `(0, 0)`<br/>高程 `0m ～ +220m` | 貫穿天際的黑色世界樹核心巨構，外部懸浮三道巨型冰藍協議力場環。 | 三區協議鎖全數解除後力場瓦解，搭乘高速低溫磁軌電梯直登樹冠星界爐心。 | • 同步站 `#6 核心塔底`<br/>• **最終 Boss：奧丁的殘響**<br/>• 雙結局互動終端 |

---

## 六、 鏡頭（Phantom Camera）與打擊感調校表（Juice Spec）

動作遊戲好不好玩，一半取決於「回饋反饋」而非模型面數。以下是原型期即需實裝的回饋參數：

| 事件 | 頓幀 Hitstop | 鏡頭震動（Trauma） | 視聽與粒子回饋 |
| :--- | :---: | :---: | :--- |
| **鍛鐵流重劈命中** | `45 ms` | `0.25` | 冰藍電漿火花飛濺 + 金屬重擊低頻音 + 敵人擊退位移 |
| **完美盾反（Parry）** | `90 ms` | `0.50` | 鏡頭微幅推近 FOV `-6°`（0.15s 回彈）+ 硬光六角衝擊波 + 清脆共鳴金屬聲 + 義肢散熱蒸汽粒子 |
| **霜彈命中弱點／標記** | `20 ms` | `0.15` | 目標處炸出全息盧恩標記環 + 高頻磁軌穿透聲 |
| **低語流擊碎異象真核** | `110 ms` | `0.70` | 畫面短暫 0.1s 反色／強烈色差閃爍 + 暗紫幾何碎片爆裂 + 低頻空間坍縮音效 |
| **切換高共鳴／脈衝掃描** | `0 ms` | `0.18` | 球形暗紫掃描波 Shader 以 `45m/s` 向外擴散，掃過的隱藏物件浮現邊緣發光（Fresnel Glow） |
| **觸發認知過載（100）** | `120 ms` | `0.85` | 全螢幕故障撕裂 Glitch + 強烈心跳巨響 + 義肢紅光警報閃爍 |

### 第三人稱相機狀態預設值（Phantom Camera 切換）
- **探索態**：臂長 `4.2m`、右肩偏移 `(+0.65m, +1.55m)`、FOV `70°`（突顯巨構建築的壓迫高度）。
- **戰鬥鎖定態**：臂長 `4.8m`、FOV `74°`、LookAt 目標設為「主角與鎖定敵人之間 35% 權重插值點」，防止鏡頭急劇甩動暈眩。
- **巨型 Boss 態**：臂長拉遠至 `6.2m`、FOV `80°`、相機高度微降並略微仰角，讓玩家同時看清 Boss 動作與宏偉場景。
