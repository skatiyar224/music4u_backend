const HomeSection = require('../../models/HomeSection');
const { sendJSON } = require('../../helpers/response');
const { asString, asBool, asId } = require('../../helpers/body');
const { previewRules } = require('../../services/ruleEngine');

const VALID_SORT = ['smart', 'trending', 'random', 'newest', 'oldest', 'name', 'duration'];

function serializeSection(s) {
  const o = s.toObject ? s.toObject() : { ...s };
  const platform = o.platform || (o.content_source === 'audio' ? 'audio' : 'video');
  return {
    ...o,
    id: String(o._id),
    platform,
    content_source: platform === 'audio' ? 'audio' : 'youtube',
    is_active: o.is_active ? 1 : 0,
    rules: (o.rules || []).map((r) => ({
      id: String(r._id),
      field: r.field,
      operator: r.operator,
      value: r.value,
      weight: r.weight ?? 1,
    })),
  };
}

async function list(req, res) {
  try {
    const filter = {};
    if (req.query.platform === 'audio' || req.query.platform === 'video') {
      filter.platform = req.query.platform;
    }
    const items = await HomeSection.find(filter).sort({ platform: 1, sort_order: 1, _id: 1 });
    const data = items.map(serializeSection);
    return sendJSON(res, { success: true, data, sections: data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    const title = asString(body.title);
    if (!title) return sendJSON(res, { success: false, message: 'title required' }, 422);

    const slug =
      asString(body.slug) ||
      title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    const platform = body.platform === 'video' || body.content_source === 'youtube' ? 'video' : 'audio';

    const sec = await HomeSection.create({
      title,
      slug,
      subtitle: asString(body.subtitle) || '',
      icon: asString(body.icon) || (platform === 'audio' ? 'music' : 'youtube'),
      platform,
      content_source: platform === 'audio' ? 'audio' : 'youtube',
      match_mode: body.match_mode === 'any' ? 'any' : 'all',
      sort_mode: VALID_SORT.includes(body.sort_mode) ? body.sort_mode : 'smart',
      sort_order: Number(body.sort_order) || 0,
      is_active: asBool(body.is_active, true),
      item_limit: Number(body.item_limit) || 12,
      rules: [],
    });

    return sendJSON(res, { success: true, id: String(sec._id), data: serializeSection(sec) });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Create failed' }, 500);
  }
}

async function update(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.id || req.query.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);

    const sec = await HomeSection.findById(id);
    if (!sec) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    if (body.title !== undefined) sec.title = asString(body.title) || sec.title;
    if (body.slug !== undefined) sec.slug = asString(body.slug);
    if (body.subtitle !== undefined) sec.subtitle = asString(body.subtitle);
    if (body.icon !== undefined) sec.icon = asString(body.icon) || sec.icon;
    if (body.platform === 'audio' || body.platform === 'video') {
      sec.platform = body.platform;
      sec.content_source = body.platform === 'audio' ? 'audio' : 'youtube';
    } else if (body.content_source === 'audio' || body.content_source === 'youtube') {
      sec.content_source = body.content_source;
      sec.platform = body.content_source === 'audio' ? 'audio' : 'video';
    }
    if (body.match_mode !== undefined) sec.match_mode = body.match_mode === 'any' ? 'any' : 'all';
    if (body.sort_mode !== undefined && VALID_SORT.includes(body.sort_mode)) sec.sort_mode = body.sort_mode;
    if (body.sort_order !== undefined) sec.sort_order = Number(body.sort_order) || 0;
    if (body.is_active !== undefined) sec.is_active = asBool(body.is_active, sec.is_active);
    if (body.item_limit !== undefined) sec.item_limit = Number(body.item_limit) || 12;

    await sec.save();
    return sendJSON(res, { success: true, data: serializeSection(sec) });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await HomeSection.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

async function rules(req, res) {
  try {
    const id = asId(req.query.section_id || req.query.id);
    if (!id) return sendJSON(res, { success: false, message: 'section_id required' }, 422);
    const sec = await HomeSection.findById(id);
    if (!sec) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    const list = (sec.rules || []).map((r) => ({
      id: String(r._id),
      field: r.field,
      operator: r.operator,
      value: r.value,
      weight: r.weight ?? 1,
    }));
    return sendJSON(res, { success: true, rules: list, data: list });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function addRule(req, res) {
  try {
    const body = req.body || {};
    const sectionId = asId(body.section_id || body.id);
    const field = asString(body.field);
    const operator = asString(body.operator) || '=';
    const value = asString(body.value);
    const weight = Number(body.weight) || 1;

    if (!sectionId) return sendJSON(res, { success: false, message: 'section_id required' }, 422);
    if (!field || !value) return sendJSON(res, { success: false, message: 'field and value required' }, 422);

    const sec = await HomeSection.findById(sectionId);
    if (!sec) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    sec.rules.push({ field, operator, value, weight });
    await sec.save();

    const list = sec.rules.map((r) => ({
      id: String(r._id),
      field: r.field,
      operator: r.operator,
      value: r.value,
      weight: r.weight ?? 1,
    }));
    return sendJSON(res, { success: true, rules: list, data: list });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to add rule' }, 500);
  }
}

async function deleteRule(req, res) {
  try {
    const body = req.body || {};
    const ruleId = asId(body.id || body.rule_id);
    const sectionId = asId(body.section_id);
    if (!ruleId) return sendJSON(res, { success: false, message: 'rule id required' }, 422);

    const sec = sectionId
      ? await HomeSection.findById(sectionId)
      : await HomeSection.findOne({ 'rules._id': ruleId });
    if (!sec) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    sec.rules = sec.rules.filter((r) => String(r._id) !== String(ruleId));
    await sec.save();

    const list = sec.rules.map((r) => ({
      id: String(r._id),
      field: r.field,
      operator: r.operator,
      value: r.value,
      weight: r.weight ?? 1,
    }));
    return sendJSON(res, { success: true, rules: list, data: list });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to delete rule' }, 500);
  }
}

async function preview(req, res) {
  try {
    const body = req.body || {};
    let rulesList = body.rules;
    let platform = body.platform;
    let contentSource = body.content_source;
    let matchMode = body.match_mode;
    let sortMode = body.sort_mode;
    let itemLimit = body.item_limit;

    if (body.section_id) {
      const sec = await HomeSection.findById(body.section_id).lean();
      if (sec) {
        rulesList = rulesList || sec.rules;
        platform = platform || sec.platform;
        contentSource = contentSource || sec.content_source;
        matchMode = matchMode || sec.match_mode;
        sortMode = sortMode || sec.sort_mode;
        itemLimit = itemLimit || sec.item_limit;
      }
    }

    const items = await previewRules({
      rules: rulesList || [],
      platform,
      content_source: contentSource || 'audio',
      match_mode: matchMode || 'all',
      sort_mode: sortMode || 'smart',
      item_limit: itemLimit || 12,
    });
    return sendJSON(res, { success: true, data: items, songs: items, count: items.length });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Preview failed' }, 500);
  }
}

module.exports = { list, create, update, remove, rules, addRule, deleteRule, preview };
