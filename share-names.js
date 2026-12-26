// Readable aircraft names for the exported tournament images. Same labels as web/vehicles.py (LABELS), plus the
// older aircraft that have flown in a tournament. An aircraft that is missing here falls back to its id.
const LIST = `
f_15ex F-15EX 鹰 II
su_35s Su-35S 苏-35S
j_35 J-35 歼-35
mig_35 MiG-35 米格-35
rafale_c_f3 Rafale C F3 阵风
rafale_m_f3r Rafale M F3R 舰载阵风
rafale_eg_greece Rafale EG 阵风·希腊
ef_2000_aesa EF-2000 AESA 德台风
ef_2000_typhoon_aesa Typhoon AESA 英台风
ef_2000a_aesa EF-2000A AESA 意台风
f_35a F-35A 闪电 II·美国
f_35a_japan F-35A 闪电 II·日本
f_35a_germany F-35A 闪电 II·德国
f_35a_italy F-35A 闪电 II·意大利
f_35a_netherlands F-35A 闪电 II·荷兰
f_35a_finland F-35A 闪电 II·芬兰
f_35a_raaf F-35A 闪电 II·澳洲
f_35i_adir F-35I Adir 强者
f_15ia F-15IA 鹰·以色列
su_30sm2 Su-30SM2 苏-30SM2
j_16 J-16 歼-16
su_27sm Su-27SM 苏-27SM 侧卫
j_11b J-11B 歼-11B 侧卫
j_11a J-11A 歼-11A 侧卫
j_11 J-11 歼-11 侧卫
j_10a J-10A 歼-10A 猛龙
j_15 J-15 歼-15 飞鲨
j_15t J-15T 歼-15T 飞鲨
su_27 Su-27 苏-27 侧卫
su_33 Su-33 苏-33 海侧卫
fa_18e_block_2 F/A-18E Block 2 超级大黄蜂
fa_18f_block_2_raaf F/A-18F Block 2 超级大黄蜂·澳洲
su_30sm Su-30SM 苏-30SM
su_30mkm Su-30MKM 苏-30·马来西亚
su_30mkk Su-30MKK 苏-30·中国
su_30mk2v_venezuela Su-30MK2V 苏-30·委内瑞拉
j_10c J-10C 歼-10C 猛龙
ef_2000_block_10 EF-2000 Block 10 德台风
ef_2000_fgr4 Typhoon FGR.4 英台风
ef_2000a EF-2000A 意台风
f_2a_adtw F-2A ADTW 飞行开发实验团
f_2a F-2A 支援战斗机
f_16i_sufa F-16I Sufa 雷暴
f_15c_golden_eagle F-15C Golden Eagle 金鹰
saab_jas39e JAS 39E 鹰狮
f_16c_block_52_aesa F-16C Block 52 AESA 战隼
f_15e F-15E 攻击鹰
f_15i_raam F-15I Ra'am 雷霆
mirage_2000_9ead_uae Mirage 2000-9EAD 幻影·阿联酋
f_16a_block_72v_china F-16V Block 72 战隼
mirage_2000_5f Mirage 2000-5F 幻影
mirage_2000_5ei Mirage 2000-5EI 幻影
mirage_2000_5eg_mk2_greece Mirage 2000-5EG Mk.2 幻影·希腊
f_16c_block_50 F-16C Block 50 战隼
su_34 Su-34 苏-34 鸭嘴兽
f_15j_kai F-15J Kai 鹰·改
f_15c_msip2 F-15C MSIP II 鹰
fa_18c_late F/A-18C 大黄蜂·后期
fa_18c_mlu_2_finland F/A-18C MLU 2 大黄蜂·芬兰
mig_29m_9_15 MiG-29M 米格-29M
fa_18c_late_switzerland F/A-18C 大黄蜂·瑞士后期
mig_29m2_egypt MiG-29M2 米格-29·埃及
fa_18d_late_malaysia F/A-18D 大黄蜂·马来西亚
fa_18c_finland F/A-18C 大黄蜂·芬兰
f_16c_block_40_barak_2 F-16C Barak II 闪电
mig_29kr_9_41r MiG-29KR 米格-29KR
mig_29k_india MiG-29K 米格-29K·印度
fa_18a_hug_2_raaf F/A-18A HUG 2 大黄蜂·澳洲
f_15c_baz_msip F-15C Baz MSIP 鹰
fa_18d_late F/A-18D 大黄蜂·后期
f_14a_iriaf F-14A IRIAF 雄猫·伊朗
saab_jas39c_thailand JAS 39C 鹰狮·泰国
saab_jas39c JAS 39C 鹰狮
f_16am_block_15_mlu_belgium F-16AM Block 15 战隼·比利时
f_16a_block_20_mlu F-16A Block 20 MLU 战隼
mig_29smt_9_19 MiG-29SMT 米格-29SMT
saab_jas39_pre_serie JAS 39 鹰狮·预生产型
f_16am_block_20_mlu_netherlands F-16AM Block 20 战隼·荷兰
saab_jas39c_south_africa JAS 39C 鹰狮·南非
f_16a_block_15_adf F-16A ADF 战隼
saab_jas39d JAS 39D 鹰狮
saab_jas39c_hungary JAS 39C 鹰狮·匈牙利
saab_jas39a JAS 39A 鹰狮
f_16d_block_40_barak_2 F-16D Barak II 闪电
f_16am_block_20_mlu_norway F-16AM MLU 战隼·挪威
mig_29n MiG-29N 米格-29N
kfir_c10_colombia Kfir C.10 幼狮·哥伦比亚
f_16a_block_15_adf_italy F-16A ADF 战隼·意大利
f_16a_block_15_ocu_thailand F-16A OCU 战隼·泰国
f_16bm_indonesia F-16BM 战隼·印尼
jf_17 JF-17 枭龙
saab_ja37di_f21 JA 37DI F21 雷式
f_16xl F-16XL 战隼
f-4f_kws_lv F-4F KWS LV 鬼怪
mig-21_bison MiG-21 Bison 米格-21 野牛
f_4f_kws_lv_wtd61 F-4F WTD 61 鬼怪
yak_141 Yak-141 雅克-141
f_4e_aup_greece F-4E AUP 鬼怪·希腊
saab_ja37di JA 37DI 雷式
tornado_f3_late Tornado F.3 狂风·后期
f_14d F-14D 超级雄猫
mig_29_9_12_sniper MiG-29 Sniper 米格-29 狙击手
f_14b F-14B 雄猫
j_8f J-8F 歼-8F
jh_7a2 JH-7A2 歼轰-7A2 飞豹
mig_29_9_12g MiG-29G 米格-29G
f_14d_vf_11 F-14D VF-11 超级雄猫
m_346fa M-346FA 高级教练机
av_8b_plus AV-8B+ 海鹞
mig_29_9_13 MiG-29 9.13 米格-29
mirage_4000 Mirage 4000 幻影
f-5th_thailand F-5TH 虎·泰国
av_8b_plus_italy AV-8B+ 海鹞·意大利
sea_harrier_fa2 Sea Harrier FA.2 海鹞
fa_18c_early F/A-18C 大黄蜂·早期
fa_18c_switzerland F/A-18C 大黄蜂·瑞士
f_15a F-15A 鹰
f_15j F-15J 鹰
f_14a_early F-14A 雄猫·早期
cf_188a_canada CF-188A 大黄蜂·加拿大
mig_29_9_12_germany MiG-29 9.12 米格-29·德国
f_16aj F-16AJ 战隼
mig_29_9_12 MiG-29 9.12 米格-29
f_16a_block_15_ocu_belgium F-16A OCU 战隼·比利时
f_16a_block_15_belgium F-16A Block 15 战隼·比利时
f_15a_iaf F-15A 鹰·以色列
su_25tm Su-25TM 苏-25TM
mig_29_9_12b_hungary MiG-29B 米格-29·匈牙利
mirage_2000d_rmv Mirage 2000D RMV 幻影
f_20a F-20A 虎鲨
f_16a_block_10_netz_mod F-16A Netz 战隼·改
fa_18a F/A-18A 大黄蜂
f_16a_block_10 F-16A Block 10 战隼
jh_7a_prototype JH-7A 歼轰-7A 原型
tornado_ids_de_assta3_sle Tornado IDS ASSTA3 狂风
jh_7a JH-7A 歼轰-7A 飞豹
f-4ej_kai F-4EJ Kai 鬼怪·改
fa_18a_raaf F/A-18A 大黄蜂·澳洲
mirage_2000c_s5 Mirage 2000C S5 幻影
f_16a_block_10_iaf F-16A Netz 战隼·以色列
f_16a_block_10_norway F-16A 战隼·挪威
mirage_2000c_s4 Mirage 2000C S4 幻影
tornado_gr4 Tornado GR.4 狂风
f_16a_block_5_netherlands F-16A 战隼·荷兰
f-4e_kurnass_2000 F-4E Kurnass 2000 大锤
harrier_gr7 Harrier GR.7 鹞
mirage_2000d_r1 Mirage 2000D R1 幻影
f-4s F-4S 鬼怪 II
mirage_f1c_200 Mirage F1C-200 幻影
f-4j F-4J 鬼怪 II
mig_23mld MiG-23MLD 米格-23MLD
saab_ja37d JA 37D 雷式
tornado_f3 Tornado F.3 狂风
f-4jk F-4J UK 鬼怪
tornado_adv Tornado ADV 狂风
mirage_f1c Mirage F1C 幻影
f-4m_fgr2 Phantom FGR.2 鬼怪
kfir_c7 Kfir C.7 幼狮
f-4k Phantom FG.1 鬼怪
mirage_f1ct Mirage F1CT 幻影
a7m2 A7M2 烈风
bf-109e-3_japan Bf 109E-3 日本
bf-109e-4 Bf 109E-4
bf-109e-7 Bf 109E-7
bf-109f-1 Bf 109F-1
bf-109f-4 Bf 109F-4
bf-109f-4_hungary Bf 109F-4 匈牙利
bf-109f-4_trop Bf 109F-4 热带型
bf-109f-4_usa Bf 109F-4 美国
bf-109g-6 Bf 109G-6
bf-109k-4 Bf 109K-4
f-4e_iaf F-4E 鬼怪·以色列
f-5c F-5C 自由战士
f-5e F-5E 虎 II
f-5e_aidc F-5E 虎 II·AIDC
f-5e_fcu_thailand F-5E FCU 虎 II·泰国
f4u-1a F4U-1A 海盗
f4u-1a_japan F4U-1A 海盗·日本
f8f1b F8F-1B 熊猫
f8f1b_france F8F-1B 熊猫·法国
j2m2 J2M2 雷电
j_7d J-7D 歼-7D
j_8b J-8B 歼-8B
la-7 La-7 拉-7
la-7_dolgushin La-7 拉-7·多尔古申
meteor_fmk3 Meteor F Mk 3 流星
meteor_fmk3_navy Meteor F Mk 3 流星·海军
mig-17 MiG-17 米格-17
mig-17_china MiG-17 米格-17·中国
mig-21_bis MiG-21bis 米格-21
mig-21_bis_lazur MiG-21bis 米格-21·Lazur
mig-21_bis_sau MiG-21bis 米格-21·SAU
mig-21_bis_sau_hungary MiG-21bis 米格-21·匈牙利
mig_21_bis_finland MiG-21bis 米格-21·芬兰
mig_23ml MiG-23ML 米格-23
mig_23mla MiG-23MLA 米格-23
p-39n P-39N 空中眼镜蛇
p-400 P-400 空中眼镜蛇
spitfiremkii Spitfire Mk II 喷火
yak-1b Yak-1B 雅克-1B
yak-1b_luftwaffe Yak-1B 雅克-1B·德国
yak-3 Yak-3 雅克-3
yak-3_france Yak-3 雅克-3·法国
yak-3_vk107 Yak-3 VK-107 雅克-3
yak-3u Yak-3U 雅克-3U
yak-9u Yak-9U 雅克-9U
`;
const names = new Map(LIST.trim().split('\n').map(l => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]));

export const craftName = id => names.get(id) || String(id || '机型不明').replace(/_/g, ' ').toUpperCase();
