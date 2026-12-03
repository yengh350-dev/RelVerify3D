// Keep one in-flight read per asset. A failed asset can be retried independently.
function cachedResource(load, label) {
  let pending;
  return () => {
    pending ??= Promise.resolve().then(load).catch(cause => {
      pending = undefined;
      throw Object.assign(new Error(label + '读取失败，请检查数据文件后重试', { cause }), {
        code: 'SCENE_RESOURCE_UNAVAILABLE', status: 503,
      });
    });
    return pending;
  };
}

export function selectBarnMap(maps, id) {
  const map = maps.find(item => item.id === id);
  if (!map) throw Object.assign(new Error('所选 BARN 地图未安装，请重新选择地图'), {
    code: 'MAP_NOT_INSTALLED', status: 422,
  });
  return map;
}

// predictDistance consumes 12 normalized occupancy features and three dense layers.
function validCostModel(model) {
  function vector(values, width) {
    return Array.isArray(values) && values.length === width && values.every(Number.isFinite);
  }
  if (model?.schema !== 'relverify3d.cost-model.v1' ||
      !vector(model.mean, 12) || !vector(model.std, 12) || model.std.some(s => s <= 0) ||
      !Array.isArray(model.weights) || model.weights.length !== 6) return false;

  // All twelve BARN features are in [0, 1]. Bound pre-activations to reject
  // finite but unusable weights/scales that would overflow during prediction.
  let bounds = model.mean.map((mu, i) => Math.max(Math.abs(mu), Math.abs(1 - mu)) / model.std[i]);
  if (!bounds.every(Number.isFinite)) return false;
  const dimensions = [12];
  for (let index = 0; index < 6; index += 2) {
    const matrix = model.weights[index], bias = model.weights[index + 1];
    if (!Array.isArray(bias) || bias.length !== 1 || !Array.isArray(bias[0])) return false;
    const width = bias[0].length;
    if (!width || !vector(bias[0], width) || !Array.isArray(matrix) ||
        matrix.length !== bounds.length || !matrix.every(row => vector(row, width))) return false;
    const sumBounds = bias[0].map(Math.abs);
    matrix.forEach((row, i) => row.forEach((w, j) => { sumBounds[j] += bounds[i] * Math.abs(w); }));
    if (!sumBounds.every(Number.isFinite)) return false;
    dimensions.push(width);
    bounds = Array(width).fill(1); // absolute maximum after tanh
  }
  return dimensions[3] === 1 && (model.architecture === undefined ||
    (Array.isArray(model.architecture) && model.architecture.length === dimensions.length &&
     dimensions.every((width, i) => width === model.architecture[i])));
}

export function createSceneResources(readJSON) {
  const maps = cachedResource(async () => {
    const data = await readJSON('barn-maps.json');
    if (!Array.isArray(data?.maps) || !data.maps.every(m => Number.isInteger(m?.id)))
      throw new Error('无效的 BARN 地图索引');
    return data.maps;
  }, 'BARN 地图');
  const model = cachedResource(async () => {
    const value = await readJSON('cost-model.json');
    if (!validCostModel(value))
      throw new Error('无效的学习成本模型');
    return value;
  }, 'BARN 学习成本模型');
  return {
    maps,
    async load(config, { geometryOnly = false } = {}) {
      if (config.domain !== 'barn') {
        if (config.ordering === 'learned' && !geometryOnly)
          throw Object.assign(new Error('学习模型仅支持 BARN 地图'), { code: 'UNSUPPORTED_ORDERING', status: 422 });
        return { map: null, model: null };
      }
      const [selected, costModel] = await Promise.all([
        maps().then(items => selectBarnMap(items, config.mapId)),
        config.ordering === 'learned' && !geometryOnly ? model() : null,
      ]);
      return { map: selected, model: costModel };
    },
  };
}
