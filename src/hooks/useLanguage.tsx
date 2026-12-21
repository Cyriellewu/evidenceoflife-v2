import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useAuth } from '@/hooks/useAuth';

export type Lang = 'zh' | 'en';

const translations: Record<string, Record<Lang, string>> = {
  // Primary nav
  'nav.today': { zh: '今天', en: 'Day' },
  'nav.calendar': { zh: '日历', en: 'Calendar' },
  'nav.recap': { zh: '回顾', en: 'Recap' },
  'nav.dues': { zh: 'Dues', en: 'Dues' },
  'nav.places': { zh: '地图', en: 'Map' },
  'nav.notes': { zh: '便签', en: 'Notes' },
  'nav.links': { zh: 'Links', en: 'Links' },
  'nav.profile': { zh: '我的', en: 'Me' },
  // Today modes
  'mode.plan': { zh: '计划', en: 'Plan' },
  'mode.recap': { zh: '回顾', en: 'Recap' },
  'mode.timeline': { zh: '时间线', en: 'Timeline' },
  'mode.viewTimeline': { zh: '今日整体 Timeline', en: "Today's Full Timeline" },
  // TodayView
  'today.leftToday': { zh: '今日剩余', en: 'Remaining' },
  'today.hoursPassed': { zh: '今日已过', en: 'Elapsed' },
  'today.timeRecorded': { zh: '时间已记录', en: 'time recorded' },
  'today.doneToday': { zh: '今日完成', en: 'Done today' },
  'today.whatYouDid': { zh: '你做了什么', en: 'What you did' },
  'today.noTasks': { zh: '还没有完成任务', en: 'No tasks completed yet' },
  'today.placeholder': { zh: '刚刚做了什么？', en: 'What happened?' },
  'today.painting': { zh: '每日一画', en: 'Painting of the day' },
  'capture.placeholderThen': { zh: '那时做了什么？', en: 'What happened then?' },
  'capture.log': { zh: '记录', en: 'Log' },
  'today.listening': { zh: '正在听...', en: 'Listening...' },
  'today.add': { zh: '添加', en: 'Add' },
  'today.addTime': { zh: '+ 添加时间', en: '+ add time' },
  'today.remainPrefix': { zh: '还剩', en: '' },
  'today.onlyToGo': { zh: '件', en: ' to go' },
  'today.thingsDone': { zh: '件已完成', en: ' done' },
  'profile.time': { zh: '时间', en: 'Time' },
  // Plan
  'plan.list': { zh: '📋 列表', en: '📋 List' },
  'plan.timeline': { zh: '📊 时间线', en: '📊 Timeline' },
  'plan.hours': { zh: '小时', en: 'hours' },
  'plan.selected': { zh: '已选', en: 'Selected' },
  'plan.minutes': { zh: '分钟', en: 'min' },
  'plan.inputPlaceholder': { zh: '输入名称，回车添加', en: 'Type name and press Enter' },
  'plan.dot.inputPlaceholder': { zh: '输入名称，回车添加', en: 'Type name and press Enter' },
  'plan.tasks': { zh: '任务', en: 'Tasks' },
  'plan.deadlinesHabits': { zh: 'Dues & 习惯', en: 'Deadlines & Habits' },
  'plan.addTask': { zh: '添加任务...', en: 'Add a task...' },
  'plan.timeSlot': { zh: '时间段', en: 'Time slot' },
  'plan.setReminder': { zh: '设置提醒', en: 'Set Reminder' },
  'plan.repeatDaily': { zh: '每天重复', en: 'Repeat daily' },
  'plan.stopRepeatDaily': { zh: '停止每天重复', en: 'Stop repeating daily' },
  'plan.dailyBadge': { zh: '每天', en: 'Daily' },
  'plan.dailyBadgeHint': { zh: '每天重复 · 再长按取消', en: 'Repeats daily · long-press again to stop' },
  'plan.repeatDailyOn': { zh: '已设为每天重复·明天起自动出现', en: 'Set to repeat daily · appears automatically from tomorrow' },
  'plan.repeatDailyOff': { zh: '已停止每天重复', en: 'Stopped repeating daily' },
  'plan.addAndStart': { zh: '添加并开始计时', en: 'Add & start timer' },
  'plan.grouped': { zh: '分组', en: 'Grouped' },
  'plan.flat': { zh: '列表', en: 'Flat' },
  'plan.done': { zh: '已完成', en: 'Done' },
  'plan.seg.anytime': { zh: '随时', en: 'Anytime' },
  'plan.seg.morning': { zh: '早晨', en: 'Morning' },
  'plan.seg.afternoon': { zh: '下午', en: 'Afternoon' },
  'plan.seg.evening': { zh: '晚间', en: 'Evening' },
  'plan.fullTimeline': { zh: '今日整体 Timeline >', en: "Today's Full Timeline >" },
  'plan.dragHere': { zh: '拖拽任务到这里', en: 'Drag tasks here' },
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
  'focus.overlayContinuing': { zh: '继续计时', en: 'Resume' },
  'focus.overlayFocusing': { zh: '专注中', en: 'Focusing' },
  'focus.resumeChip': { zh: '继续', en: 'Resume' },
  'plan.resumeHere': { zh: '从此继续', en: 'Resume here' },
  'plan.startFocusTimer': { zh: '开始专注计时', en: 'Start focus timer' },
  'profile.title': { zh: '个人设置', en: 'Profile Settings' },
  'profile.displayName': { zh: '显示名称', en: 'Display Name' },
  'profile.wakeTime': { zh: '起床时间', en: 'Wake Time' },
  'profile.bedtime': { zh: '睡觉时间', en: 'Bedtime' },
  'profile.homepageImage': { zh: '首页图片', en: 'Homepage Image' },
  'profile.changeImage': { zh: '更换图片', en: 'Change Image' },
  'profile.language': { zh: '语言', en: 'Language' },
  'profile.signOut': { zh: '退出登录', en: 'Sign Out' },
  'settings.routeRecording': { zh: '打开 App 时记录位置', en: 'Record location while the app is open' },
  'settings.routeRecordingHelp': {
    zh: '网页版在后台或锁屏时拿不到位置。记录只存在这台设备上。',
    en: 'The web app gets no location in the background or when locked. Points stay on this device.',
  },
  'settings.routeRecordingDemo': { zh: '演示里不能记录位置。', en: 'Not available in the demo.' },
  'profile.save': { zh: '保存', en: 'Save' },
  'profile.journey': { zh: '你的生活', en: 'Your Life' },
  'profile.journeyDesc': { zh: '记录你走过的每一天', en: 'Evidence of Life' },
  'profile.days': { zh: '记录天数', en: 'Days Recorded' },
  'profile.moments': { zh: '活动瞬间', en: 'Moments' },
  'profile.places': { zh: '去过地点', en: 'Places' },
  'profile.tasksDone': { zh: '记录事件', en: 'Events' },
  'profile.memory': { zh: '回忆', en: 'Memory' },
  'profile.memoryDesc': { zh: '来自你的生活记录', en: 'From your life records' },
  // Quick tags
  'tag.hangout': { zh: '聚会', en: 'Hangout' },
  'tag.dineOut': { zh: '外食', en: 'Dine out' },
  'tag.cook': { zh: '做饭', en: 'Cook' },
  'tag.groceries': { zh: '买菜', en: 'Groceries' },
  'tag.walk': { zh: '散步', en: 'Walk' },
  'tag.coffee': { zh: '咖啡', en: 'Coffee' },
  'tag.movie': { zh: '电影', en: 'Movie' },
  'today.noMoments': { zh: '还没有记录', en: 'No moments yet' },
  // Dues
  'dues.title': { zh: 'Dues & 习惯', en: 'Deadlines & Habits' },
  'dues.subtitle': { zh: '追踪 dues、习惯并积累进度', en: 'Track deadlines, habits & accumulate progress' },
  'dues.deadlinePlaceholder': { zh: '加个截止任务，比如「周五交论文」', en: 'Add a deadline, e.g. “essay due Friday”' },
  'dues.habitPlaceholder': { zh: '新习惯或项目...', en: 'New habit or project...' },
  'dues.deadline': { zh: '📅 Due', en: '📅 Deadline' },
  'dues.habit': { zh: '🔄 习惯', en: '🔄 Habit' },
  'dues.deadlines': { zh: 'Dues', en: 'Deadlines' },
  'dues.habits': { zh: '习惯', en: 'Habits' },
  'dues.completed': { zh: '已完成', en: 'Completed' },
  'dues.markDone': { zh: '标记完成', en: 'Mark done' },
  'dues.completedLabel': { zh: '已完成', en: 'Completed' },
  'dues.addToToday': { zh: '添加到今天', en: 'Add to today' },
  'dues.addedToToday': { zh: '已添加到今天', en: 'Added to today' },
  'dues.add': { zh: '添加', en: 'Add' },
  'dues.addLink': { zh: '添加链接', en: 'Add link' },
  'dues.addPhoto': { zh: '添加图片', en: 'Add photo' },
  'dues.addDeadline': { zh: '添加期限', en: 'Add deadline' },
  'dues.remove': { zh: '移除', en: 'Remove' },
  'dues.progress': { zh: '进度', en: 'Progress' },
  'dues.punchCard': { zh: '打卡记录', en: 'Punch card' },
  'dues.emptyDeadlines': { zh: '暂时没有截止任务。在下面写一个，比如「周五交论文」。', en: 'Nothing due. Type a deadline below, like “essay due Friday”.' },
  'dues.emptyHabits': { zh: '还没有习惯。在下面写一件想坚持的小事，比如「跑步」。', en: 'No habits yet. Type something repeatable below, like “run”.' },
  'dues.empty': { zh: '还没有项目，添加期限或习惯', en: 'No items yet. Add a deadline or habit.' },
  'dues.completed_count': { zh: '已完成', en: 'completed' },
  'dues.total': { zh: '总计', en: 'total' },
  'dues.overdue': { zh: '已逾期', en: 'overdue' },
  'dues.left': { zh: '剩余', en: 'left' },
  'dues.habitProject': { zh: '习惯 / 项目', en: 'Habit / Project' },
  'dues.photo': { zh: '照片', en: 'Photo' },
  'dues.link': { zh: '链接', en: 'Link' },
  'dues.labelOptional': { zh: '名称 (可选)', en: 'Label (optional)' },
  'dues.addBtn': { zh: '添加', en: 'Add' },
  'dues.todayUrgent': { zh: '今日 / 紧急', en: 'Today / Urgent' },
  'upcoming.today': { zh: '今天', en: 'today' },
  'upcoming.tomorrow': { zh: '明天', en: 'tomorrow' },
  'upcoming.yesterday': { zh: '昨天', en: 'yesterday' },
  'upcoming.daysAgo': { zh: '逾期{n}天', en: '{n} days ago' },
  'upcoming.inDays': { zh: '{wd} · {n}天后', en: '{wd} · in {n} days' },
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
  'dues.voiceListening': { zh: '正在听...', en: 'Listening...' },
  'dues.addStep': { zh: '+ 添加步骤', en: '+ Add step' },
  'dues.steps': { zh: '步骤', en: 'Steps' },
  'chatbot.confirmAdd': { zh: '确认添加', en: 'Confirm' },
  'chatbot.confirmAll': { zh: '全部确认', en: 'Confirm all' },
  'chatbot.continue': { zh: '继续说', en: 'Continue' },
  'chatbot.analyzing': { zh: 'AI 分析中...', en: 'Analyzing...' },
  'chatbot.listening': { zh: '正在聆听，请开始说话...', en: 'Listening, start speaking...' },
  'chatbot.collapseDetail': { zh: '收起详情', en: 'Hide detail' },
  'chatbot.expandDetail': { zh: '查看详情', en: 'View detail' },
  'chatbot.noDeadline': { zh: '无截止日期', en: 'No deadline' },
  'chatbot.setDeadline': { zh: '设置截止日期', en: 'Set deadline' },
  'chatbot.oneTime': { zh: '一次性', en: 'One-time' },
  'chatbot.habit': { zh: '习惯', en: 'Habit' },
  'chatbot.title': { zh: '语音输入', en: 'Voice input' },
  'chatbot.startListening': { zh: '开始语音输入', en: 'Start voice input' },
  'chatbot.stopListening': { zh: '停止聆听', en: 'Stop listening' },
  'dues.days': { zh: '天', en: 'days' },
  // Plan Drift
  'drift.title': { zh: '计划偏移', en: 'Plan Drift' },
  'drift.completed': { zh: '已完成', en: 'completed' },
  'drift.missed': { zh: '没赶上', en: 'Skipped' },
  'drift.overtime': { zh: '超时', en: 'Overtime' },
  'drift.unplanned': { zh: '计划外', en: 'Unplanned' },
  'drift.task': { zh: '个任务', en: 'task' },
  'drift.tasks': { zh: '个任务', en: 'tasks' },
  'drift.event': { zh: '个事件', en: 'event' },
  'drift.events': { zh: '个事件', en: 'events' },
  'drift.plan': { zh: '计划', en: 'plan' },
  'drift.actual': { zh: '实际', en: 'actual' },
  'drift.execPlanned': { zh: '计划', en: 'Planned' },
  'drift.execFocused': { zh: '专注', en: 'Focused' },
  'drift.execParallel': { zh: '本段多任务重叠；柱高为墙钟并集（未重复计时）', en: 'Overlapping tasks in this window — bar uses merged wall time (no double count).' },
  'drift.execSliceEmpty': { zh: '本段暂无任务明细', en: 'No task detail in this slice' },
  // Plan view
  'plan.whatToEat': { zh: '吃什么', en: 'What to eat' },
  'plan.comingUp': { zh: '即将到来', en: 'Coming up' },
  'plan.scheduled': { zh: '已排期', en: 'scheduled' },
  'plan.now': { zh: '现在', en: 'now' },
  'plan.timelineName': { zh: '时间线', en: 'Timeline' },
  // Chatbot
  'chatbot.typePlaceholder': { zh: '输入文字...', en: 'Type here...' },
  // Notes / Sticky
  'notes.header': { zh: '便签', en: 'Notes' },
  'notes.reminder': { zh: '随手记', en: 'Reminders' },
  'notes.freeTime': { zh: '闲来做', en: "When I'm Free" },
  'notes.reminderSub': { zh: '随时记，不急', en: 'Jot it down, no rush' },
  'notes.freeTimeSub': { zh: '闲下来可以做的', en: 'Things to do when free' },
  'notes.notePlaceholder.reminder': { zh: '便签标题，如"国内要买的"', en: 'Note title, e.g. "Books to read"' },
  'notes.notePlaceholder.freeTime': { zh: '便签标题，如"想看的电影"', en: 'Note title, e.g. "Movies to watch"' },
  'notes.addItem': { zh: '添加项目...', en: 'Add item...' },
  'notes.empty': { zh: '还没有笔记，在下面写一条', en: 'No notes yet — type one below' },
  'notes.confirmDelete': { zh: '删除?', en: 'Delete?' },
  // Library: organise (categories, drag to reorder)
  'library.category.new': { zh: '新建分类', en: 'New category' },
  'library.category.defaultName': { zh: '新分类', en: 'New category' },
  'library.category.rename': { zh: '重命名分类', en: 'Rename category' },
  'library.category.delete': { zh: '删除分类', en: 'Delete category' },
  'library.category.color': { zh: '切换颜色', en: 'Change colour' },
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
  'map.photo': { zh: '张照片', en: 'photo' },
  'map.photos': { zh: '张照片', en: 'photos' },
  'map.noPhotosYet': { zh: '暂无照片', en: 'No photos yet' },
  // Recap time
  'recap.setTime': { zh: '设置时间', en: 'Set time' },
  'recap.startTime': { zh: '开始', en: 'Start' },
  'recap.endTime': { zh: '结束', en: 'End' },
  'recap.missed': { zh: '没赶上', en: 'Skipped' },
  'recap.notes': { zh: '备注', en: 'Notes' },
  'recap.notePlaceholder': { zh: '写点什么…', en: 'Write a note…' },
  'recap.editMoment': { zh: '编辑瞬间', en: 'Edit moment' },
  'recap.setMainPhoto': { zh: '设为主图', en: 'Set as main photo' },
  'recap.mainPhoto': { zh: '这是主图', en: 'Main photo' },
  'recap.active': { zh: '专注', en: 'focused' },
  'recap.timeline': { zh: '时间线', en: 'Timeline' },
  'recap.moments': { zh: '个瞬间', en: 'moments' },
  'recap.moment': { zh: '个瞬间', en: 'moment' },
  'recap.lifeReplay': { zh: '生活回放', en: 'Life Replay' },
  'recap.generate': { zh: '生成', en: 'Generate' },
  'recap.generateFailed': { zh: '生成失败', en: 'Could not generate story' },
  'recap.morning': { zh: '上午', en: 'Morning' },
  'recap.afternoon': { zh: '下午', en: 'Afternoon' },
  'recap.evening': { zh: '晚上', en: 'Evening' },
  'recap.night': { zh: '深夜', en: 'Night' },
  'recap.detail': { zh: '详情', en: 'detail' },
  'recap.hideDetail': { zh: '收起详情', en: 'Hide detail' },
  'recap.viewDetail': { zh: '查看详情', en: 'View detail' },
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
  // Profile custom tags
  'profile.planTags': { zh: '计划标签', en: 'Plan Tags' },
  'profile.recapTags': { zh: '回顾标签', en: 'Recap Tags' },
  'profile.emojiOptions': { zh: 'Emoji 选项', en: 'Emoji Options' },
  'profile.addPlanTag': { zh: '添加 Plan 标签...', en: 'Add plan tag...' },
  'profile.addRecapTag': { zh: '添加 Recap 标签...', en: 'Add recap tag...' },
  'profile.pasteEmoji': { zh: '粘贴 emoji...', en: 'Paste emoji...' },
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
  // Weekly Evidence Digest — Progress Principle, no streak pressure
  'weekly.title': { zh: '这一周', en: 'This week' },
  'weekly.activeDays': { zh: '记录天数', en: 'days recorded' },
  'weekly.focusMin': { zh: '专注分钟', en: 'focus min' },
  'weekly.moments': { zh: '瞬间', en: 'moments' },
  'weekly.photos': { zh: '照片', en: 'photos' },
  'weekly.places': { zh: '地点', en: 'places' },
  'weekly.kept': { zh: '本周留住的', en: 'Kept this week' },
  // Memory Horizons — zoom the Revisit loop out across week / month / year
  'horizon.title': { zh: '回看', en: 'Revisit' },
  'horizon.week': { zh: '周', en: 'Week' },
  'horizon.month': { zh: '月', en: 'Month' },
  'horizon.year': { zh: '年', en: 'Year' },
  'horizon.activeDays': { zh: '记录天数', en: 'days recorded' },
  'horizon.focusMin': { zh: '专注分钟', en: 'focus min' },
  'horizon.moments': { zh: '瞬间', en: 'moments' },
  'horizon.photos': { zh: '照片', en: 'photos' },
  'horizon.places': { zh: '地点', en: 'places' },
  'horizon.special': { zh: '值得记住', en: 'kept' },
  'horizon.keptLabel': { zh: '留住的话', en: 'In your words' },
  'horizon.empty': { zh: '这段时间还没有记录', en: 'Nothing here yet' },
  // SideNav phase groups
  // Landing — header & hero
  'landing.tagline': { zh: '你真的活过的证据', en: 'Proof you actually lived' },
  'landing.journal.title': { zh: '把你真正活过的日子，记下来。', en: 'Keep a journal of the life you actually lived.' },
  'landing.journal.sub': { zh: '给 ADHD 和“时间盲”的你：计划和真正发生的事，放在同一页。', en: 'For ADHD and time-blind days: your plan and what really happened, on one page.' },
  'landing.journal.shotAlt': { zh: '一天的回顾页：拍立得照片、贴纸和手写的笔记（示例数据）', en: 'A day in the Recap: polaroid photos, stickers and handwritten notes (sample data)' },
  'landing.journal.shotCaption': { zh: '回顾页里的一天，示例数据', en: 'One day in the Recap, sample data' },
  'landing.cta.demoLink': { zh: '或者先看看演示', en: 'or look around the demo first' },
  'landing.how.h2.journal': { zh: '一天是这样被留下来的', en: 'How a day gets kept' },
  'landing.eyebrow': { zh: '给 ADHD 和“时间盲”的你', en: 'For ADHD and time-blind days' },
  'landing.heroTitle1': { zh: '计划了六件事，', en: 'You planned six things.' },
  'landing.heroTitle2': { zh: '这一天去哪了？', en: 'Where did the day go?' },
  'landing.heroSub': {
    zh: '把计划和真正发生的事放在同一条时间线上：开一个专注计时，它会记下你实际花掉的时间；结束时顺手记一句。时间不再凭空消失，也不用写日记作业。',
    en: 'See your plan next to what actually happened, on one timeline. Start a focus timer and it records the real time you spent; jot a line when you finish. Time stops vanishing, and there is no journaling homework.',
  },
  // Landing — four phases (shared by stats pills & how-it-works)
  'landing.phase.plan': { zh: '规划', en: 'Plan' },
  'landing.phase.live': { zh: '投入', en: 'Live' },
  'landing.phase.capture': { zh: '留存', en: 'Capture' },
  'landing.phase.revisit': { zh: '回望', en: 'Revisit' },
  'landing.stat.planSub': { zh: '任务、截止与日常汇于一条时间线', en: 'tasks, dues and routines on one timeline' },
  'landing.stat.liveSub': { zh: '专注计时记录真实时间', en: 'focus sessions record real time' },
  'landing.stat.captureSub': { zh: '笔记、照片、地点与链接', en: 'notes, photos, places and links' },
  'landing.stat.revisitSub': { zh: '按日、年与地图重温', en: 'browse by day, year and map' },
  // Landing — step details
  'landing.step.plan.title': { zh: '在一天溜走之前规划它', en: 'Plan the day before it runs away' },
  'landing.step.plan.body': { zh: '把任务、日常、日历导入和截止日期放到一条流动的时间线上。', en: 'Put tasks, routines, calendar imports and deadlines onto one living timeline.' },
  'landing.step.live.title': { zh: '把意图变成被记录的时间', en: 'Turn intent into recorded time' },
  'landing.step.live.body': { zh: '从时间线开启一次专注，让你真正投入的时间留在任务上。', en: 'Start a focus session from the timeline so the hours you actually live stay attached to the task.' },
  'landing.step.capture.title': { zh: '留下它发生过的证据', en: 'Capture the evidence it happened' },
  'landing.step.capture.body': { zh: '趁记忆还新鲜，补上笔记、照片、心情、地点或链接。', en: 'Add the note, photo, mood, place or link while the memory is still fresh.' },
  'landing.step.revisit.title': { zh: '按时间与地点重新打开生活', en: 'Reopen life by time and place' },
  'landing.step.revisit.body': { zh: '计划与瞬间沉淀为可随时重温的日、周、月、年和地图。', en: 'Plans and moments settle into a day, week, month, year and map you can revisit anytime.' },
  // Landing — module groups
  'landing.group.core.label': { zh: '核心循环', en: 'Core loop' },
  'landing.group.core.caption': { zh: '每个人最先学会的主循环。', en: 'The main loop everyone learns first.' },
  'landing.group.evidence.label': { zh: '证据类型', en: 'Evidence types' },
  'landing.group.evidence.caption': { zh: '证明生活真实发生的素材。', en: 'The material that proves life happened.' },
  'landing.group.obligations.label': { zh: '生活事务', en: 'Life obligations' },
  'landing.group.obligations.caption': { zh: '推动生活运转的事情。', en: 'The things that keep life moving.' },
  // Landing — modules
  'landing.mod.today.title': { zh: '今日时间线', en: 'Today timeline' },
  'landing.mod.today.body': { zh: '一个界面承载醒着的每一刻：计划、导入事件、待办与记录下的瞬间。', en: 'A single surface for plans, imported events, todos and recorded moments across your waking hours.' },
  'landing.mod.focus.title': { zh: '专注时段', en: 'Focus sessions' },
  'landing.mod.focus.body': { zh: '用番茄钟式的专注记录真实工作时间，并归到它发生的那一天。', en: 'Log real work time from a pomodoro-style session and attach it to the day it happened.' },
  'landing.mod.recap.title': { zh: '快速回顾', en: 'Fast recaps' },
  'landing.mod.recap.body': { zh: '用简短的笔记、照片、心情和标签收尾，不必把记录变成作业。', en: 'Close the loop with short notes, photos, moods and tags without turning journaling into homework.' },
  'landing.mod.recall.title': { zh: '日历与地图回溯', en: 'Calendar and map recall' },
  'landing.mod.recall.body': { zh: '按时间和地点重温你的日子，周、月、年和地图视图让回忆毫不费力。', en: 'Revisit your days by time and place, with week, month, year and map views that make recall effortless.' },
  'landing.mod.photo.title': { zh: '照片证据', en: 'Photo evidence' },
  'landing.mod.photo.body': { zh: '给瞬间附上视觉凭证，让平凡的日子在回看时重新有质感。', en: 'Attach visual proof to moments so ordinary days regain texture when you look back.' },
  'landing.mod.place.title': { zh: '地点记忆', en: 'Place memory' },
  'landing.mod.place.body': { zh: '标记餐厅、咖啡馆、公园、博物馆和旅行，再在私人地图上重新发现它们。', en: 'Tag restaurants, cafes, parks, museums and trips, then rediscover them on a personal map.' },
  'landing.mod.link.title': { zh: '链接与资料', en: 'Links and references' },
  'landing.mod.link.body': { zh: '保存带预览的有用链接，让一天周围的资料始终连着那一天。', en: 'Save useful links with previews so the references around a day stay connected to the day itself.' },
  'landing.mod.dues.title': { zh: '截止与待办', en: 'Deadlines and dues' },
  'landing.mod.dues.body': { zh: '追踪紧急工作、多步骤事务、提醒、照片和链接，不再淹没在笔记里。', en: 'Track urgent work, multi-step obligations, reminders, photos and links without losing them in notes.' },
  'landing.mod.habits.title': { zh: '无负担的习惯', en: 'Habits without guilt' },
  'landing.mod.habits.body': { zh: '把可重复的日常作为生活的一部分呈现，而不是让你羞愧的连签机器。', en: 'Keep repeatable routines visible as part of life, not as a streak machine designed to shame you.' },
  'landing.private.title': { zh: '默认私密', en: 'Private by default' },
  'landing.private.body': { zh: '它被打造成个人的记忆系统，不是社交动态，也不是又一层公开表演。你的瞬间可随时一键导出为 JSON——即使有一天我们不在了，它仍然属于你。', en: 'Built as a personal memory system, not a social feed and not another public performance layer. Export your moments as JSON anytime — even if we disappear, your evidence stays yours.' },
  // Landing — product positioning, how-it-works, narrative
  'landing.product.h2': { zh: '为你的每日计划而生的私人记忆层', en: 'A private memory layer for your daily planning' },
  'landing.product.body': {
    zh: '大多数效率工具只记得你计划了什么，大多数日记则等你自己想起发生了什么。Evidence of Life 把两者连起来：你规划这一天、真正去过它，而证据——专注时间、照片、地点、截止日期、习惯和链接——会自动留存，让未来的你能按时间和地点重新打开它。',
    en: 'Most productivity apps remember what you planned. Most journals wait for you to remember what happened. Evidence of Life connects both: you plan the day, live it, and the evidence — focus time, photos, places, deadlines, habits and links — stays attached, so future-you can reopen it by time and place.',
  },
  'landing.how.h2': { zh: '一个闭环：规划、投入、留存、回望', en: 'One loop: plan, live, capture, revisit' },
  'landing.how.sub': {
    zh: '同一天一直向前流动。你不需要离开「效率模式」才能进入「回忆模式」。',
    en: 'The same day flows forward. You do not leave productivity mode to enter memory mode.',
  },
  'landing.narrative': {
    zh: '「大多数效率工具只记得你计划了什么，大多数日记则等你想起发生了什么。Evidence of Life 把两者连起来——让日子真的累积起来。」',
    en: 'Most productivity apps remember what you planned. Most journals wait for you to remember what happened. Evidence of Life connects both — so the days actually add up.',
  },
  'landing.narrative.label': { zh: '核心营销叙事', en: 'Core marketing narrative' },
  // Landing — header nav & CTAs
  'landing.nav.product': { zh: '产品', en: 'Product' },
  'landing.nav.positioning': { zh: '定位', en: 'Positioning' },
  'landing.nav.how': { zh: '玩法', en: 'How it works' },
  'landing.cta.signIn': { zh: '登录', en: 'Sign in' },
  'landing.cta.startFree': { zh: '免费开始', en: 'Start free' },
  'landing.cta.createAccount': { zh: '创建免费账号', en: 'Create free account' },
  'landing.cta.exploreDemo': { zh: '体验实时演示', en: 'Explore live demo' },
  'landing.cta.liveDemo': { zh: '实时演示', en: 'Live demo' },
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
  'landing.demo.caption': { zh: '公开演示 · 示例数据', en: 'Public demo. Sample data.' },
  // Landing — feature pillars
  'landing.pillar.center.title': { zh: '一天的指挥中心', en: 'Daily command center' },
  'landing.pillar.center.body': { zh: '在一条时间线上规划、记录、专注与回顾，不必把一天散落在笔记、日历、计时器和相册里。', en: 'Plan, capture, focus and review in one timeline instead of spreading your day across notes, calendar, timers and photos.' },
  'landing.pillar.capture.title': { zh: '记忆优先的捕捉', en: 'Memory-first capture' },
  'landing.pillar.capture.body': { zh: '每个瞬间都带着上下文：笔记、照片、心情、地点、标签和链接，让未来的你看到的不只是一个任务标题。', en: 'Moments keep context: notes, photos, mood, place, tags and links, so future-you sees more than a task title.' },
  'landing.pillar.recall.title': { zh: '日历与地图回溯', en: 'Calendar and map recall' },
  'landing.pillar.recall.body': { zh: '你的生活可以按时间和地点重新打开，月、年和地图视图让回忆毫不费力。', en: 'Your life becomes browsable by time and place, with month, year and map views that make recall effortless.' },
  // Landing — positioning / marketing angle
  'landing.product.eyebrow': { zh: '产品定位', en: 'Product positioning' },
  'landing.angle.eyebrow': { zh: '营销定位', en: 'Marketing angle' },
  'landing.angle.h2': { zh: '介于效率与记忆之间的新品类', en: 'A new category between productivity and memory' },
  'landing.angle.body': {
    zh: '它不想做心理治疗、企业项目管理，也不想做公开的习惯排行榜。它只是一个安静的地方，帮你为时间变成的样子保留凭证。',
    en: 'The product is not trying to be therapy, enterprise project management, or a public habit leaderboard. It is a calm place to keep receipts for what your time became.',
  },
  'landing.angle.todo.title': { zh: '对比待办应用', en: 'Against todo apps' },
  'landing.angle.todo.body': { zh: '待办止于意图。Evidence of Life 把意图和结果留在一起。', en: 'Todos stop at intention. Evidence of Life keeps intention and outcome together.' },
  'landing.angle.journal.title': { zh: '对比日记应用', en: 'Against journals' },
  'landing.angle.journal.body': { zh: '空白页门槛太高。这里的记忆，从你已经计划并完成的事自然生长出来。', en: 'Blank pages are high friction. Here, memory grows from the work you already planned and finished.' },
  'landing.angle.habit.title': { zh: '对比习惯打卡', en: 'Against habit trackers' },
  'landing.angle.habit.body': { zh: '连签优化的是服从。这个产品保留的是上下文、进展和真实的生活质感。', en: 'Streaks optimize compliance. This product preserves context, progress and lived texture.' },
  'landing.fit.title': { zh: '最契合的人', en: 'Best-fit users' },
  'landing.fit.1': { zh: '到周末会问「我这周到底做了什么？」的人。', en: 'People who end the week asking, "What did I actually do?"' },
  'landing.fit.2': { zh: '想要进展凭证、又不想被僵硬效率系统绑住的创造者、学生和自由职业者。', en: 'Builders, students and freelancers who want proof of progress without a rigid productivity system.' },
  'landing.fit.3': { zh: '想把回忆按日期和地点整理好的旅行者、父母和爱反思的人。', en: 'Travelers, parents and reflective people who want memories organized by day and place.' },
  'landing.fit.4': { zh: '同时应付截止、日常、笔记和链接，却想要一份平静日常记录的人。', en: 'Anyone juggling deadlines, routines, notes and links but wanting one calm daily record.' },
  'landing.promise.eyebrow': { zh: '产品承诺', en: 'Product promise' },
  'landing.promise.h3': { zh: '一个尊重平凡生活的日常系统', en: 'A daily system that respects ordinary life' },
  'landing.outcome.1.title': { zh: '更少重建', en: 'Less reconstruction' },
  'landing.outcome.1.body': { zh: '不必再从日历事件、截图和聊天记录里拼凑你的一天。', en: 'Stop piecing together your day from calendar events, screenshots and chat history.' },
  'landing.outcome.2.title': { zh: '更诚实的进展', en: 'More honest progress' },
  'landing.outcome.2.body': { zh: '把计划的时间、专注的时间和真实活过的瞬间并排看清楚。', en: 'See planned time, focused time and lived moments side by side.' },
  'landing.outcome.3.title': { zh: '更丰厚的档案', en: 'A richer archive' },
  'landing.outcome.3.body': { zh: '把平凡的日子变成可检索的证据，而不是任它消失。', en: 'Turn ordinary days into searchable evidence instead of letting them disappear.' },
  // Landing — final CTA
  'landing.final.h2': { zh: '今天过得怎么样？记一笔吧。', en: 'How did today go? Write it down.' },
  'landing.final.body': {
    zh: '规划今天，留住真正发生过的一切，让你的日历和地图悄悄沉淀成一份值得回来的私人档案。',
    en: 'Plan today, capture what actually happened, and let your calendar and map quietly become a private archive worth coming back to.',
  },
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
