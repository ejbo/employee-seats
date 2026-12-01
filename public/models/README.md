# 3D 道具模型 / 3D prop models

这些模型来自 Kenney 的 [Furniture Kit](https://kenney.nl/assets/furniture-kit)（2.0），以
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布，可自由用于任何用途，无需署名；我们仍在此致谢
Kenney（[www.kenney.nl](https://www.kenney.nl)）。

The models in this folder come from Kenney's [Furniture Kit](https://kenney.nl/assets/furniture-kit) (2.0),
released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required;
thank you, Kenney ([www.kenney.nl](https://www.kenney.nl)).

## 处理方式 / Processing

模型用 glTF-Transform 以 meshopt 压缩后随仓库分发，运行时由 three-stdlib 内置的 meshopt 解码器解码，**不会访问外网**。
不要改用 Draco：它的解码器会从 CDN 拉取。

Each file was re-compressed with glTF-Transform (meshopt) and ships with the app. The meshopt decoder is
bundled with three-stdlib, so nothing is fetched at runtime. Do not switch to Draco: its decoder is loaded
from a CDN.

```bash
npx @gltf-transform/cli optimize "<kit>/Models/GLTF format/<name>.glb" public/models/<name>.glb \
  --compress meshopt --texture-compress false --simplify false
```

## 映射 / Mapping

物件库 key → 模型的映射在 `src/lib/map/glb-props.ts`；没有模型的物件回退到 `src/lib/map/object-specs.ts` 的程序化规格。

Catalog keys map to files in `src/lib/map/glb-props.ts`; objects without a model fall back to the procedural
specs in `src/lib/map/object-specs.ts`.
