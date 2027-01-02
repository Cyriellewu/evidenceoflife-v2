import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useAuth } from '@/hooks/useAuth';

export type Lang = 'zh' | 'en';

const translations: Record<string, Record<Lang, string>> = {
  // Primary nav
  'nav.today': { zh: '今天', en: 'Day' },
  'nav.calendar': { zh: '日历', en: 'Calendar' },
  'nav.places': { zh: '地图', en: 'Map' },
  'nav.profile': { zh: '我的', en: 'Me' },
  // TodayView
  // Short enough to fit the phone Recap composer at 375px beside the dock chip, +, mic and send.
  'today.placeholder': { zh: '刚刚做了什么', en: "What's new?" },
  'capture.placeholderThen': { zh: '那时做了什么？', en: 'What happened then?' },
  // Plan
  'plan.addTask': { zh: '添加任务...', en: 'Add a task...' },
  'plan.timeSlot': { zh: '时间段', en: 'Time slot' },
  'plan.setReminder': { zh: '设置提醒', en: 'Set Reminder' },
  'plan.repeatDaily': { zh: '每天重复', en: 'Repeat daily' },
  'plan.stopRepeatDaily': { zh: '停止每天重复', en: 'Stop repeating daily' },
  'plan.dailyBadge': { zh: '每天', en: 'Daily' },
  'plan.dailyBadgeHint': { zh: '每天重复 · 再长按取消', en: 'Repeats daily · long-press again to stop' },
  'plan.repeatDailyOn': { zh: '已设为每天重复·明天起自动出现', en: 'Set to repeat daily · appears automatically from tomorrow' },
  'plan.repeatDailyOff': { zh: '已停止每天重复', en: 'Stopped repeating daily' },
  'plan.grouped': { zh: '分组', en: 'Grouped' },
  'plan.flat': { zh: '列表', en: 'Flat' },
  'plan.done': { zh: '已完成', en: 'Done' },
  'plan.seg.anytime': { zh: '随时', en: 'Anytime' },
  // Same words as Recap's day parts (recap.morning / recap.evening).
  'plan.seg.morning': { zh: '上午', en: 'Morning' },
  'plan.seg.afternoon': { zh: '下午', en: 'Afternoon' },
  'plan.seg.evening': { zh: '晚上', en: 'Evening' },
  'plan.dragHere': { zh: '拖拽任务到这里', en: 'Drag tasks here' },
  'plan.dragHereHint': { zh: '左边是任务清单，拖到这边就排进今天的计划。', en: 'Left side is your task list. This side becomes today’s plan.' },
  'plan.sampleBlock': { zh: '示例任务', en: 'Example task' },
  'plan.sampleTimeRange': { zh: '09:00 → 10:00', en: '09:00 → 10:00' },
  'plan.block.plan': { zh: '计划', en: 'Plan' },
  'plan.block.doing': { zh: '进行中', en: 'Doing' },
  'plan.block.done': { zh: '完成', en: 'Done' },
  'plan.block.actual': { zh: '实际', en: 'Actual' },
  'plan.bar.plan': { zh: '计划', en: 'plan' },
  'plan.bar.done': { zh: '完成', en: 'done' },
  'plan.dropToSchedule': { zh: '松手排进计划', en: 'Drop to schedule' },
  'plan.dropToLogActual': { zh: '记录实际时间', en: 'Log actual time' },
  'plan.status.done': { zh: '已完成', en: 'Done' },
  'plan.status.planned': { zh: '已排期', en: 'Planned' },
  'plan.workType': { zh: '工作类型', en: 'Work type' },
  'plan.workTypeHeading': { zh: '工作类型', en: 'Work Type' },
  'plan.expandSteps': { zh: '展开步骤', en: 'Expand steps' },
  'plan.collapseSteps': { zh: '收起步骤', en: 'Collapse steps' },
  'plan.addSteps': { zh: '添加步骤', en: 'Add steps' },
  'plan.stepComplete': { zh: '标记步骤完成', en: 'Mark step complete' },
  'plan.stepIncomplete': { zh: '标记步骤未完成', en: 'Mark step incomplete' },
  'plan.saveTime': { zh: '保存时间', en: 'Save time' },
  'plan.cancelEditTime': { zh: '取消修改时间', en: 'Cancel editing time' },
  'plan.reminder.web': { zh: '网页', en: 'Web' },
  'plan.reminder.email': { zh: '邮件', en: 'Email' },
  // Auto categories (src/lib/autoTag.ts ids)
  'category.study': { zh: '学习', en: 'Study' },
  'category.work': { zh: '工作', en: 'Work' },
  'category.admin': { zh: '事务', en: 'Admin' },
  'category.life': { zh: '生活', en: 'Life' },
  'category.health': { zh: '健康', en: 'Health' },
  'category.event': { zh: '活动', en: 'Event' },
  'category.social': { zh: '社交', en: 'Social' },
  'category.finance': { zh: '财务', en: 'Finance' },
  'category.travel': { zh: '出行', en: 'Travel' },
  'category.shopping': { zh: '购物', en: 'Shopping' },
  'plan.timerStartedAt': { zh: '计时开始于', en: 'Timer started at' },
  'plan.resumeTimer': { zh: '继续计时', en: 'Resume timer' },
  'plan.resetTimer': { zh: '重新开始计时', en: 'Reset timer' },
  // Focus timer — "Continue later" = end this phase (save segment, task stays open)
  'focus.endPhase': { zh: '阶段性结束', en: 'End this phase' },
  'focus.endPhaseHint': {
    zh: '保存本段专注并结束本轮；任务未完成，可再点计时开启新一轮。',
    en: 'Save this block and close the timer. Still open — tap the timer anytime to resume a fresh stretch.',
  },
  'focus.recordProgress': { zh: '记录进度', en: 'Record' },
  'focus.recordProgressHint': {
    zh: '把当前进度记在任务上并结束本轮；之后可从列表或时间线接着计时。',
    en: 'Save this progress on the task and close the timer. Resume anytime from the list or timeline.',
  },
  'focus.completeTask': { zh: '完成任务', en: 'Complete' },
  'plan.resumeHere': { zh: '从此继续', en: 'Resume here' },
  'plan.startFocusTimer': { zh: '开始专注计时', en: 'Start focus timer' },
  'profile.bedtime': { zh: '睡觉时间', en: 'Bedtime' },
  'settings.routeRecording': { zh: '记录位置', en: 'Record location' },
  'settings.routeRecordingDemo': { zh: '记录位置和 iPhone 小组件需要注册账号。', en: 'Location and the iPhone widget need an account.' },
  'profile.days': { zh: '记录天数', en: 'Days Recorded' },
  // Quick tags
  'tag.hangout': { zh: '聚会', en: 'Hangout' },
  'tag.dineOut': { zh: '外食', en: 'Dine out' },
  'tag.cook': { zh: '做饭', en: 'Cook' },
  'tag.groceries': { zh: '买菜', en: 'Groceries' },
  'tag.walk': { zh: '散步', en: 'Walk' },
  'tag.coffee': { zh: '咖啡', en: 'Coffee' },
  'tag.movie': { zh: '电影', en: 'Movie' },
  // Dues
  'dues.deadlinePlaceholder': { zh: '比如：周五交论文', en: 'e.g. essay due Fri' },
  'dues.habitPlaceholder': { zh: '新习惯或项目...', en: 'New habit or project...' },
  'dues.deadline': { zh: '📅 Due', en: '📅 Deadline' },
  'dues.habit': { zh: '🔄 习惯', en: '🔄 Habit' },
  'dues.completed': { zh: '已完成', en: 'Completed' },
  'dues.addedToToday': { zh: '已添加到今天', en: 'Added to today' },
  'dues.add': { zh: '添加', en: 'Add' },
  'dues.addDeadline': { zh: '添加期限', en: 'Add deadline' },
  'dues.remove': { zh: '移除', en: 'Remove' },
  'dues.emptyDeadlines': { zh: '暂时没有截止，在下面加一个。', en: 'Nothing due. Add one below.' },
  'dues.emptyHabits': { zh: '还没有习惯，在下面加一个。', en: 'No habits yet. Add one below.' },
  'dues.empty': { zh: '还没有项目，添加期限或习惯', en: 'No items yet. Add a deadline or habit.' },
  'dues.photo': { zh: '照片', en: 'Photo' },
  'dues.link': { zh: '链接', en: 'Link' },
  'dues.labelOptional': { zh: '名称 (可选)', en: 'Label (optional)' },
  'dues.addBtn': { zh: '添加', en: 'Add' },
  'upcoming.today': { zh: '今天', en: 'today' },
  'upcoming.tomorrow': { zh: '明天', en: 'tomorrow' },
  'upcoming.yesterday': { zh: '昨天', en: 'yesterday' },
  'upcoming.daysAgo': { zh: '{n}天前到期', en: 'due {n} days ago' },
  'upcoming.monthDay': { zh: '{m}月{d}日', en: '{mon} {d}' },
  'upcoming.wd.0': { zh: '周日', en: 'Sun' },
  'upcoming.wd.1': { zh: '周一', en: 'Mon' },
  'upcoming.wd.2': { zh: '周二', en: 'Tue' },
  'upcoming.wd.3': { zh: '周三', en: 'Wed' },
  'upcoming.wd.4': { zh: '周四', en: 'Thu' },
  'upcoming.wd.5': { zh: '周五', en: 'Fri' },
  'upcoming.wd.6': { zh: '周六', en: 'Sat' },
  'upcoming.all': { zh: '全部', en: 'all' },
  'upcoming.allMore': { zh: '全部 · 另有{n}项', en: 'all · +{n} more' },
  'upcoming.nothing': { zh: '本周没有截止', en: 'nothing due this week' },
  'upcoming.food': { zh: '吃什么？', en: 'what to eat?' },
  'dues.upcoming': { zh: '即将到来', en: 'Upcoming' },
  'dues.addStep': { zh: '+ 添加步骤', en: '+ Add step' },
  'dues.steps': { zh: '步骤', en: 'Steps' },
  // Reminder popovers on an opened deadline / habit and on its steps.
  'dues.reminders': { zh: '提醒', en: 'Reminders' },
  'dues.stepReminder': { zh: '步骤提醒', en: 'Step reminder' },
  'dues.reminderEnable': { zh: '打开提醒', en: 'Enable reminder' },
  'dues.reminderDisable': { zh: '关闭提醒', en: 'Disable reminder' },
  'dues.reminderRemove': { zh: '删除提醒', en: 'Remove reminder' },
  'dues.reminderBrowser': { zh: '浏览器通知', en: 'Browser notification' },
  'dues.reminderEmail': { zh: '邮件', en: 'Email' },
  'dues.reminderRecurring': { zh: '重复提醒', en: 'Recurring reminder' },
  'dues.reminderNeedsDeadline': { zh: '先给它加一个截止日期。', en: 'Add a deadline to this item first.' },
  'dues.reminderEvery': { zh: '每{n}天', en: 'Every {n}d' },
  'dues.reminderDaysBefore': { zh: '提前{n}天', en: '{n}d before' },
  'dues.reminderHoursBefore': { zh: '提前{n}小时', en: '{n}h before' },
  'dues.reminderMinBefore': { zh: '提前{n}分钟', en: '{n}min before' },
  'dues.preset.1h': { zh: '提前1小时', en: '1h before' },
  'dues.preset.1d': { zh: '提前1天', en: '1 day before' },
  'dues.preset.3d': { zh: '提前3天', en: '3 days before' },
  'dues.preset.1w': { zh: '提前1周', en: '1 week before' },
  'dues.preset.daily': { zh: '每天', en: 'Daily' },
  'dues.preset.every3d': { zh: '每3天', en: 'Every 3 days' },
  'dues.preset.weekly': { zh: '每周', en: 'Weekly' },
  'dues.preset.monthly': { zh: '每月', en: 'Monthly' },
  'chatbot.confirmAdd': { zh: '确认添加', en: 'Confirm' },
  'chatbot.confirmAll': { zh: '全部确认', en: 'Confirm all' },
  'chatbot.analyzing': { zh: 'AI 分析中...', en: 'Analyzing...' },
  'chatbot.listening': { zh: '正在聆听，请开始说话...', en: 'Listening, start speaking...' },
  'chatbot.collapseDetail': { zh: '收起详情', en: 'Hide detail' },
  'chatbot.expandDetail': { zh: '查看详情', en: 'View detail' },
  'chatbot.oneTime': { zh: '一次性', en: 'One-time' },
  'chatbot.habit': { zh: '习惯', en: 'Habit' },
  'chatbot.title': { zh: '语音输入', en: 'Voice input' },
  'chatbot.startListening': { zh: '开始语音输入', en: 'Start voice input' },
  'chatbot.stopListening': { zh: '停止聆听', en: 'Stop listening' },
  // Plan Drift
  'drift.execPlanned': { zh: '计划', en: 'Planned' },
  'drift.execFocused': { zh: '专注', en: 'Focused' },
  'drift.execParallel': { zh: '本段多任务重叠；柱高为墙钟并集（未重复计时）', en: 'Overlapping tasks in this window — bar uses merged wall time (no double count).' },
  'drift.execSliceEmpty': { zh: '本段暂无任务明细', en: 'No task detail in this slice' },
  // Plan view
  'plan.whatToEat': { zh: '吃什么', en: 'What to eat' },
  'plan.comingUp': { zh: '即将到来', en: 'Coming up' },
  // Chatbot
  'chatbot.typePlaceholder': { zh: '输入文字...', en: 'Type here...' },
  // Notes / Sticky
  'notes.header': { zh: '便签', en: 'Notes' },
  'notes.addItem': { zh: '添加项目...', en: 'Add item...' },
  'notes.empty': { zh: '还没有笔记，在下面写一条', en: 'No notes yet — type one below' },
  'notes.confirmDelete': { zh: '删除?', en: 'Delete?' },
  // Library: organise (categories, drag to reorder)
  'library.category.new': { zh: '新建分类', en: 'New category' },
  'library.category.defaultName': { zh: '新分类', en: 'New category' },
  'library.category.rename': { zh: '重命名分类', en: 'Rename category' },
  'library.category.delete': { zh: '删除分类', en: 'Delete category' },
  'library.category.unsorted': { zh: '未分类', en: 'Unsorted' },
  'library.category.movedNotes': { zh: '分类已删除，便签已移到“{name}”', en: 'Category deleted; its notes moved to “{name}”' },
  'library.moveTo': { zh: '移动到…', en: 'Move to…' },
  'library.note.options': { zh: '便签选项', en: 'Note options' },
  'library.note.delete': { zh: '删除便签', en: 'Delete note' },
  'library.moveUp': { zh: '上移', en: 'Move up' },
  'library.moveDown': { zh: '下移', en: 'Move down' },
  'library.category.options': { zh: '分类选项', en: 'Category options' },
  'library.dragHandle': { zh: '拖动排序', en: 'Drag to reorder' },
  'library.dnd.instructions': {
    zh: '按空格键拿起，用方向键移动，再按空格键放下，按 Esc 取消。长按可在触屏上拖动。',
    en: 'Press space to pick up, use the arrow keys to move, space to drop, Esc to cancel. Long-press to drag on touch.',
  },
  'library.dnd.pickedUp': { zh: '已拿起“{name}”', en: 'Picked up “{name}”' },
  'library.dnd.dropped': { zh: '已放下“{name}”', en: 'Dropped “{name}”' },
  'library.dnd.cancelled': { zh: '已取消，“{name}”回到原位', en: 'Cancelled; “{name}” returned' },
  'library.dnd.movedTo': { zh: '“{name}”已移到“{target}”', en: '“{name}” moved to “{target}”' },
  // Map view
  'map.allPlaces': { zh: '所有地点', en: 'All Places' },
  'map.food': { zh: '美食', en: 'Food' },
  'map.coffee': { zh: '咖啡', en: 'Coffee' },
  'map.outdoors': { zh: '户外', en: 'Outdoors' },
  'map.culture': { zh: '文化', en: 'Culture' },
  'map.all': { zh: '全部', en: 'All' },
  'map.places': { zh: '地点', en: 'Places' },
  'map.noPlaces': { zh: '还没有地点', en: 'No places yet' },
  'map.noPlacesHint': { zh: '给你的瞬间添加位置信息', en: 'Add locations to your moments' },
  'map.visit': { zh: '次到访', en: 'visit' },
  'map.visits': { zh: '次到访', en: 'visits' },
  // Recap time
  'recap.notePlaceholder': { zh: '写点什么…', en: 'Write a note…' },
  'recap.editMoment': { zh: '编辑瞬间', en: 'Edit moment' },
  'recap.setMainPhoto': { zh: '设为主图', en: 'Set as main photo' },
  'recap.mainPhoto': { zh: '这是主图', en: 'Main photo' },
  'recap.active': { zh: '专注', en: 'focused' },
  'recap.moments': { zh: '个瞬间', en: 'moments' },
  'recap.moment': { zh: '个瞬间', en: 'moment' },
  'recap.lifeReplay': { zh: '生活回放', en: 'Life Replay' },
  'recap.generate': { zh: '生成', en: 'Generate' },
  'recap.generateFailed': { zh: '生成失败', en: 'Could not generate story' },
  'recap.morning': { zh: '上午', en: 'Morning' },
  'recap.afternoon': { zh: '下午', en: 'Afternoon' },
  'recap.evening': { zh: '晚上', en: 'Evening' },
  'recap.night': { zh: '深夜', en: 'Night' },
  // Keepsakes: a small thing kept as a cut-out sticker
  'recap.keep': { zh: '抠图', en: 'Cut out' },
  'recap.keepHint': { zh: '把照片里的东西抠出来，贴在今天的回顾里', en: 'Cut the object out of the photo and stick it on today' },
  'recap.keepSendTitle': { zh: '把这张照片发送到抠图服务器？', en: 'Send this photo to the cut-out server?' },
  'recap.keepSendBody': { zh: '服务器会去掉背景并把结果发回来，不会保存你的照片。', en: 'It removes the background and sends the result back. Your photo is not stored.' },
  'recap.keepSend': { zh: '发送并抠图', en: 'Send and cut out' },
  'recap.keepModelTitle': { zh: '下载抠图模型？', en: 'Download the cut-out model?' },
  'recap.keepConfirm': { zh: '只需下载一次。', en: 'It is a one-time download.' },
  'recap.keepContinue': { zh: '继续', en: 'Continue' },
  'recap.keepCancel': { zh: '取消', en: 'Cancel' },
  'recap.keepReading': { zh: '正在读取照片', en: 'Reading photo' },
  'recap.keepLibrary': { zh: '正在加载抠图工具', en: 'Loading the cut-out tool' },
  'recap.keepDownload': { zh: '正在下载模型（仅首次）', en: 'Downloading model (first time only)' },
  'recap.keepUploading': { zh: '正在发送照片', en: 'Sending photo' },
  'recap.keepWaking': { zh: '正在唤醒抠图服务器，最多约一分钟', en: 'Waking the cut-out server, this can take up to a minute' },
  'recap.keepCutting': { zh: '正在抠图', en: 'Cutting out' },
  'recap.keepNoObject': { zh: '没找到清晰的物体，已按普通照片保存。', en: 'No clear object found. Kept as a normal photo.' },
  'recap.keepScene': { zh: '这更像一整个场景，已按普通照片保存。', en: 'This looks like a scene, so it stays a normal photo.' },
  'postmarks.title': { zh: '邮戳册', en: 'Postmarks' },
  'postmarks.makeSticker': { zh: '做贴纸', en: 'Make a sticker' },
  'postmarks.count': { zh: '{n} 枚邮戳', en: '{n} kept' },
  'postmarks.emptyTitle': { zh: '剪下第一件收藏吧', en: 'Cut out your first keepsake' },
  'postmarks.emptyHint': { zh: '在今天里选一张照片，点“抠图”，它会变成带邮戳的贴纸，邮戳就收在这里。', en: 'Pick a photo on Today and tap Cut out. It becomes a sticker with a postmark, and the postmark is kept here.' },
  'recap.keepAuto': { zh: '自动抠图', en: 'Auto cut-out' },
  'recap.keepAutoHint': { zh: '添加照片后自动发送到抠图服务器，不会保存', en: 'Sends a newly added photo to the cut-out server automatically. Not stored.' },
  'recap.keepWorking': { zh: '抠图中…', en: 'Cutting out…' },
  'dictation.errPermission': { zh: '没有麦克风权限：在浏览器设置里允许这个网站用麦克风，再点一次。', en: 'No mic permission. Allow this site to use the microphone in your browser settings, then tap again.' },
  'dictation.errService': { zh: '这里用不了网页语音识别（从主屏幕打开时 iPhone 常这样），请用键盘上的麦克风说。', en: "Speech recognition isn't available here (common when opened from the iPhone home screen). Use the mic on your keyboard instead." },
  'dictation.errBusy': { zh: '麦克风被其他应用占用（比如正在通话），结束后再试，或用键盘上的麦克风。', en: 'Another app is using the mic (a call, maybe). Try again after, or use the mic on your keyboard.' },
  'dictation.errNetwork': { zh: '语音识别连不上网络，稍后再试，或用键盘上的麦克风。', en: "Speech recognition couldn't reach the network. Try later, or use the mic on your keyboard." },
  'dictation.errLanguage': { zh: '这个语言在这里识别不了，换一个试试。', en: "This language can't be recognised here. Try the other one." },
  'dictation.errOther': { zh: '语音识别没能开始，再点一次麦克风，或用键盘上的麦克风。', en: "Dictation didn't start. Tap the mic again, or use the mic on your keyboard." },
  'dictation.noSound': { zh: '还没听到声音。麦克风可能被占用，也可以用键盘上的麦克风。', en: "Nothing heard yet. The mic may be busy; you can also use the mic on your keyboard." },
  'batch.offer': { zh: '看起来是 {n} 个瞬间', en: 'These look like {n} moments' },
  'batch.offerAction': { zh: '分开记', en: 'Sort them' },
  'batch.title': { zh: '分成几个瞬间', en: 'Sort into moments' },
  'batch.titleOne': { zh: '1 个瞬间', en: '1 moment' },
  'batch.titleMany': { zh: '{n} 个瞬间', en: '{n} moments' },
  'batch.photoLabel': { zh: '第 {i} 张，共 {n} 张', en: 'Photo {i} of {n}' },
  'batch.noTime': { zh: '时间未知', en: 'Time unknown' },
  'batch.weakTime': { zh: '时间取自文件，可能不准', en: 'Time taken from the file, may be off' },
  'batch.caption': { zh: '写一句（可不填）', en: 'A line about it (optional)' },
  'batch.addPlace': { zh: '添加地点', en: 'Add place' },
  'batch.about': { zh: '说说今天', en: 'About today' },
  'batch.aboutOpen': { zh: '写一句今天…', en: 'Write a line about today…' },
  'batch.aboutPlaceholder': { zh: '今天去了哪？可以用语音说', en: 'Where did you go today?' },
  'batch.split': { zh: '分到各条', en: 'Split into moments' },
  'batch.splitAiNotice': { zh: '文字会发给 AI 服务来分段', en: 'Your text is sent to an AI service to split it' },
  'batch.splitFallback': { zh: '没分好，手动改一下。', en: "Couldn't split it well. Adjust by hand." },
  'batch.placeHintAdd': { zh: '添加「{place}」', en: 'Add “{place}”' },
  'batch.more': { zh: '更多', en: 'More' },
  'batch.addLine': { zh: '写一句', en: 'Add a line' },
  'batch.mergeUp': { zh: '并到上一个', en: 'Join the one above' },
  'batch.toPrev': { zh: '移到上一个', en: 'Move up' },
  'batch.toNext': { zh: '移到下一个', en: 'Move down' },
  'batch.splitHere': { zh: '从这张另起一个', en: 'Start a new one here' },
  'batch.leaveOut': { zh: '不要这张', en: 'Leave out' },
  'batch.save': { zh: '保存', en: 'Save' },
  'batch.saving': { zh: '正在保存 {i}/{n}…', en: 'Saving {i} of {n}…' },
  'batch.savedOne': { zh: '记好了 1 个瞬间', en: '1 moment saved' },
  'batch.savedMany': { zh: '记好了 {n} 个瞬间', en: '{n} moments saved' },
  'batch.failed': { zh: '还有 {n} 个没保存上，可以再试一次。', en: "{n} didn't save. You can try again." },
  'batch.cancel': { zh: '取消', en: 'Cancel' },
  'recap.keepBackground': { zh: '可以继续写，贴纸好了会自动换上。', en: 'Keep writing. The sticker swaps in when it is ready.' },
  'recap.keepReady': { zh: '贴纸好了', en: 'Sticker ready' },
  'recap.keepLateFailed': { zh: '这张照片没能抠出来，保留为普通照片。', en: 'Could not cut that photo out. It stays a normal photo.' },
  'recap.keepFailed': { zh: '抠图没有成功，已按普通照片保存。', en: 'Cut out did not work. Kept as a normal photo.' },
  'recap.keepServerDown': { zh: '抠图服务器没有及时响应，已按普通照片保存。', en: 'The cut-out server did not answer in time. Kept as a normal photo.' },
  'recap.keepPhoneNA': { zh: '手机上暂时用不了抠图，照片已按普通照片保存。', en: 'Cut out is not available on phones yet. Your photo stays a normal photo.' },
  'collection.title': { zh: '收藏', en: 'Collection' },
  'collection.hint': { zh: '你抠出来的收藏和它们的邮戳。', en: 'The keepsakes you cut out, with their postmarks.' },
  'collection.open': { zh: '打开', en: 'Open' },
  'postmarks.tabKeepsakes': { zh: '收藏', en: 'Keepsakes' },
  'postmarks.tabTravel': { zh: '旅行', en: 'Travel' },
  'travel.title': { zh: '旅行邮戳', en: 'Travel stamps' },
  'travel.seeAll': { zh: '查看全部', en: 'See all' },
  'travel.countries': { zh: '国家', en: 'Countries' },
  'travel.cities': { zh: '城市', en: 'Cities' },
  'travel.countryOne': { zh: '{n} 个国家', en: '{n} country' },
  'travel.countryMany': { zh: '{n} 个国家', en: '{n} countries' },
  'travel.cityOne': { zh: '{n} 座城市', en: '{n} city' },
  'travel.cityMany': { zh: '{n} 座城市', en: '{n} cities' },
  'travel.emptyHint': { zh: '在地图里记下去过的地方，每座城市和国家都会盖上一枚邮戳。', en: 'Save the places you go on the Map. Each city and country gets its own stamp here.' },
  'travel.nextHint': { zh: '下一站，留给下一枚邮戳。', en: 'Room here for the next stop.' },
  'travel.elsewhere': { zh: '其他地方', en: 'Elsewhere' },
  'travel.backToMap': { zh: '回到地图', en: 'Back to Map' },
  'postmarks.nextHint': { zh: '下一枚邮戳，留给下一件收藏。', en: 'Room here for your next keepsake.' },
  'recap.keepAlt': { zh: '收藏', en: 'Keepsake' },
  'postcard.action': { zh: '明信片', en: 'Postcard' },
  'postcard.title': { zh: '明信片', en: 'Postcard' },
  'postcard.hint': { zh: '用这条记录画一张明信片，只在本机完成。', en: 'A postcard drawn from this moment, made on your device.' },
  'postcard.making': { zh: '正在画明信片…', en: 'Drawing your postcard…' },
  'postcard.failed': { zh: '这张明信片没画成，照片可能没加载出来。', en: 'Could not draw this postcard. The photo may not have loaded.' },
  'postcard.save': { zh: '保存', en: 'Save' },
  'postcard.share': { zh: '分享', en: 'Share' },
  'postcard.templatePostcard': { zh: '明信片', en: 'Postcard' },
  'postcard.templateBadge': { zh: '徽章', en: 'Badge' },
  'postcard.badgeTitle': { zh: '徽章', en: 'Badge' },
  'postcard.badgeHint': { zh: '用这条记录画的珐琅徽章，在你的设备上生成。', en: 'An enamel badge drawn from this moment, made on your device.' },
  'postcard.template': { zh: '样式', en: 'Style' },
  'postcard.preview': { zh: '预览', en: 'Preview' },
  // Plan tags (defaults)
  'ptag.gym': { zh: '健身', en: 'Gym' },
  'ptag.library': { zh: '图书馆', en: 'Library' },
  'ptag.hw': { zh: '作业', en: 'HW' },
  'ptag.wellness': { zh: '养生', en: 'Wellness' },
  'ptag.meeting': { zh: '会议', en: 'Meeting' },
  'ptag.errands': { zh: '跑腿', en: 'Errands' },
  'ptag.study': { zh: '学习', en: 'Study' },
  // Focus recap prompt (capture trigger after a focus session ends)
  'focusRecap.titleDone': { zh: '完成了一次专注', en: 'Focus session done' },
  'focusRecap.titleSaved': { zh: '这段时间已留下', en: 'That time is saved' },
  'focusRecap.summary': { zh: '你在「{task}」上专注了 {duration}。', en: 'You focused {duration} on "{task}".' },
  'focusRecap.moodQuestion': { zh: '感觉如何？', en: 'How did it feel?' },
  'focusRecap.noteQuestion': { zh: '做成了什么？（可选）', en: 'What got done? (optional)' },
  'focusRecap.notePlaceholder': { zh: '一句话，留个证据', en: 'One line of evidence' },
  'focusRecap.skip': { zh: '跳过', en: 'Skip' },
  'focusRecap.save': { zh: '留下证据', en: 'Keep evidence' },
  'focusRecap.saved': { zh: '已留下今天的证据', en: 'Evidence kept' },
  // On This Day / Life Replay — proactively surfaces a past day
  'onThisDay.title': { zh: '那年今天', en: 'On this day' },
  'onThisDay.oneYearAgo': { zh: '一年前', en: 'One year ago' },
  'onThisDay.yearsAgo': { zh: '{n} 年前', en: '{n} years ago' },
  'onThisDay.lastMonth': { zh: '上个月今天', en: 'Last month' },
  'onThisDay.daysAgo': { zh: '{n} 天前', en: '{n} days ago' },
  'onThisDay.revisit': { zh: '重温这一天', en: 'Revisit this day' },
  'onThisDay.noText': { zh: '一段被留下的瞬间', en: 'A moment you kept' },
  // Memory Horizons — zoom the Revisit loop out across week / month / year
  'horizon.title': { zh: '回看', en: 'Revisit' },
  'horizon.activeDays': { zh: '记录天数', en: 'days recorded' },
  'horizon.moments': { zh: '瞬间', en: 'moments' },
  'horizon.photos': { zh: '照片', en: 'photos' },
  'horizon.places': { zh: '地点', en: 'places' },
  'horizon.special': { zh: '值得记住', en: 'kept' },
  'horizon.keptLabel': { zh: '留住的话', en: 'In your words' },
  'horizon.empty': { zh: '这段时间还没有记录', en: 'Nothing here yet' },
  // Landing — header & hero
  'landing.journal.title': { zh: '把你真正活过的日子，记下来。', en: 'Keep a journal of the life you actually lived.' },
  'landing.journal.sub': { zh: '给 ADHD 和“时间盲”的你：计划和真正发生的事，放在同一页。', en: 'For ADHD and time-blind days: your plan and what really happened, on one page.' },
  'landing.journal.shotAlt': { zh: '一天的回顾页：拍立得照片、贴纸和手写的笔记（示例数据）', en: 'A day in the Recap: polaroid photos, stickers and handwritten notes (sample data)' },
  'landing.journal.shotCaption': { zh: '回顾页里的一天，示例数据', en: 'One day in the Recap, sample data' },
  'landing.cta.demoLink': { zh: '或者先看看演示', en: 'or look around the demo first' },
  // Landing — modules
  'landing.private.title': { zh: '默认私密', en: 'Private by default' },
  'landing.private.body': { zh: '它被打造成个人的记忆系统，不是社交动态，也不是又一层公开表演。你的瞬间可随时一键导出为 JSON——即使有一天我们不在了，它仍然属于你。', en: 'Built as a personal memory system, not a social feed and not another public performance layer. Export your moments as JSON anytime — even if we disappear, your evidence stays yours.' },
  // Landing — header nav & CTAs
  'landing.cta.signIn': { zh: '登录', en: 'Sign in' },
  'landing.cta.createAccount': { zh: '创建免费账号', en: 'Create free account' },
  'landing.hero.note': { zh: '免费使用，代码开源（MIT）。', en: 'Free to use. The code is open source (MIT).' },
  'landing.pages.h2': { zh: '翻开看看', en: 'A few pages in' },
  'landing.page.plan': { zh: '早上把想做的事写下来，它们会排进今天。', en: 'Write down what you mean to do; it lines up on today.' },
  'landing.page.plan.alt': { zh: '今天的任务列表和一张便签（示例数据）', en: "Today's task list and a sticky note (sample data)" },
  'landing.page.month': { zh: '拍过照的那几天，月历上会自己长出一张小照片。', en: 'Days you took photos grow a tiny print on the month page.' },
  'landing.page.month.alt': { zh: '月历上带小照片的日子（示例数据）', en: 'A month calendar with small photo prints on some days (sample data)' },
  'landing.page.map': { zh: '去过的城市变成一枚邮票，钉在地球上。', en: "Cities you've been to become stamps, pinned on a globe." },
  'landing.page.map.alt': { zh: '地球上的金色图钉和一枚纽约邮票（示例数据）', en: 'A gold pin on a globe and a New York stamp (sample data)' },
  'landing.faq.h2': { zh: '常见问题', en: 'Questions' },
  'landing.faq.medical.q': { zh: '这是 ADHD 的治疗或诊断工具吗？', en: 'Is this an ADHD treatment or diagnosis tool?' },
  'landing.faq.medical.a': { zh: '不是。它是一款计划和记录工具，围绕 ADHD 和时间盲的日常感受来设计，但不是医疗或诊断工具，也不需要确诊才能用。', en: "No. It's a planning and logging app designed around how ADHD and time blindness feel day to day. It is not a medical or diagnostic tool, and you don't need a diagnosis to use it." },
  'landing.faq.free.q': { zh: '要付费吗？', en: 'Does it cost anything?' },
  'landing.faq.free.a': { zh: '不用。托管版免费使用；代码以 MIT 协议开源，你也可以自己部署。', en: 'No. The hosted app is free, and the code is open source under the MIT license, so you can also host it yourself.' },
  'landing.faq.data.q': { zh: '谁能看到我的记录？', en: 'Who can see my entries?' },
  'landing.faq.data.a': { zh: '你的记录属于你的账号，没有社交动态或公开主页。第三方统计（Amplitude 和 Google Analytics，含会话回放）只在这个公开首页运行；进入 app、演示或登录页后不会加载，也不会录制。app 内只在我们自己的数据库里记下“添加了任务”这类基本用量，不含你写的内容。可选的 AI 智能输入会把你输入的文字发送给 AI 服务处理。你可以随时把瞬间导出为 JSON。', en: 'Your entries belong to your account. There is no social feed or public profile. Third-party analytics (Amplitude and Google Analytics, including session replay) run on this public page only; they are never loaded or recording inside the app, the demo or sign-in. Inside the app we log basic usage such as "task added" to our own database, never what you write. The optional AI smart input sends the text you type to an AI service. You can export your moments as JSON anytime.' },
  'landing.faq.demo.q': { zh: '可以先试试吗？', en: 'Can I try it first?' },
  'landing.faq.demo.a': { zh: '可以。实时演示使用示例数据，不需要账号，你在里面做的操作都不会被保存。', en: 'Yes. The live demo uses sample data and needs no account. Nothing you do there is saved.' },
  // Landing — final CTA
  'landing.final.h2': { zh: '今天过得怎么样？记一笔吧。', en: 'How did today go? Write it down.' },
};

interface LanguageContextType {
  lang: Lang;
  setLang: (lang: Lang, options?: { persist?: boolean }) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: 'zh',
  setLang: () => {},
  t: (key: string) => key,
});

// Detect the language from the browser/OS locale. Used only as the fallback
// when the user has no saved preference yet; an explicit choice in Settings
// still wins and is persisted to localStorage + profile.
function detectSystemLang(): Lang {
  if (typeof navigator === 'undefined') return 'en';
  const locales = [navigator.language, ...(navigator.languages ?? [])];
  return locales.some((l) => l?.toLowerCase().startsWith('zh')) ? 'zh' : 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const stored = localStorage.getItem('app-language');
    return (stored === 'en' || stored === 'zh') ? stored : detectSystemLang();
  });
  const { profile, updateProfile } = useProfile();
  const { isDemo } = useAuth();

  useEffect(() => {
    // The demo profile's language is sample data, not the visitor's choice;
    // saving it would turn the landing and real app English for good.
    if (isDemo) return;
    const stored = localStorage.getItem('app-language');
    if (stored === 'en' || stored === 'zh') return;

    if (profile?.language && (profile.language === 'en' || profile.language === 'zh')) {
      const next = profile.language as Lang;
      setLangState(next);
      localStorage.setItem('app-language', next);
    }
  }, [profile?.language, isDemo]);

  const setLang = useCallback((newLang: Lang, options?: { persist?: boolean }) => {
    // A non-persisted switch only changes this tab's UI (e.g. the English-only
    // public demo); the saved preference and profile stay untouched.
    if (options?.persist === false) {
      setLangState(newLang);
      return;
    }
    if (newLang === lang) return;
    setLangState(newLang);
    localStorage.setItem('app-language', newLang);
    updateProfile({ language: newLang });
  }, [updateProfile, lang]);

  // Apply lang class to body for font weight
  useEffect(() => {
    document.body.classList.toggle('lang-zh', lang === 'zh');
  }, [lang]);

  const t = useCallback((key: string) => {
    const entry = translations[key];
    if (!entry) return key;
    const val = entry[lang];
    return val !== undefined ? val : key;
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useLanguage = () => useContext(LanguageContext);
