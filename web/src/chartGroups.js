function getFiniteValues(data = []) {
  return data.map(Number).filter(Number.isFinite);
}

export function getSeriesMagnitude(series) {
  const values = getFiniteValues(series?.data);
  if (values.length === 0) {
    return 0;
  }
  return Math.max(...values.map((value) => Math.abs(value)));
}

export function buildMagnitudeGroups(seriesList = [], maxRatio = 5) {
  const normalized = seriesList.map((series, index) => ({
    series,
    index,
    magnitude: getSeriesMagnitude(series),
  }));

  const zeroMagnitudeItems = normalized.filter((item) => item.magnitude <= 0);
  const positiveItems = normalized
    .filter((item) => item.magnitude > 0)
    .sort((a, b) => a.magnitude - b.magnitude || a.index - b.index);

  const groups = [];
  for (const item of positiveItems) {
    const lastGroup = groups[groups.length - 1];
    const canJoinLastGroup =
      lastGroup && item.magnitude / Math.max(lastGroup.minMagnitude, 1) <= maxRatio;

    if (canJoinLastGroup) {
      lastGroup.items.push(item);
      lastGroup.maxMagnitude = Math.max(lastGroup.maxMagnitude, item.magnitude);
    } else {
      groups.push({
        minMagnitude: item.magnitude,
        maxMagnitude: item.magnitude,
        items: [item],
      });
    }
  }

  if (zeroMagnitudeItems.length > 0) {
    if (groups.length === 0) {
      groups.push({
        minMagnitude: 0,
        maxMagnitude: 0,
        items: [...zeroMagnitudeItems],
      });
    } else {
      groups[0].items.push(...zeroMagnitudeItems);
    }
  }

  return groups.map((group, groupIndex) => {
    const items = [...group.items].sort((a, b) => a.index - b.index);
    const labels = items.map((item) => item.series.name);
    return {
      id: labels.join("|") || `numeric-group-${groupIndex}`,
      labels,
      series: items.map((item) => item.series),
      minMagnitude: group.minMagnitude,
      maxMagnitude: group.maxMagnitude,
    };
  });
}
