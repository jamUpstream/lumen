package com.jamupstream.lumen

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.content.ContextCompat
import com.facebook.react.ReactApplication
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.common.LifecycleState
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import com.facebook.react.uimanager.ViewManager
import java.util.concurrent.ConcurrentHashMap

internal class ReplyServicePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(ReplyServiceModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

internal class ReplyServiceModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "LumenReplyService"

  @ReactMethod(isBlockingSynchronousMethod = true)
  fun isChatVisible(): Boolean {
    val activity = context.currentActivity
    return context.lifecycleState == LifecycleState.RESUMED &&
      activity != null && !activity.isFinishing && !activity.isDestroyed
  }

  @ReactMethod
  fun start(id: String, promise: Promise) {
    ReplyService.pendingStarts[id] = promise
    try {
      ContextCompat.startForegroundService(context, Intent(context, ReplyService::class.java).putExtra("replyId", id))
    } catch (error: Exception) {
      ReplyService.pendingStarts.remove(id)?.reject("BACKGROUND_REPLY_UNAVAILABLE", error)
    }
  }
}

class ReplyService : Service(), HeadlessJsTaskEventListener {
  companion object {
    internal val pendingStarts = ConcurrentHashMap<String, Promise>()
  }

  private var taskContext: HeadlessJsTaskContext? = null
  private val tasks = mutableSetOf<Int>()
  private var latestStartId = 0
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    latestStartId = startId
    val replyId = intent?.getStringExtra("replyId")
    val reactContext = (application as ReactApplication).reactHost?.currentReactContext
    try {
      showProgress()
      check(!replyId.isNullOrEmpty() && reactContext != null && reactContext.hasActiveReactInstance()) {
        "The reply has no active React instance."
      }
      val context = HeadlessJsTaskContext.getInstance(reactContext)
      if (taskContext == null) {
        taskContext = context
        context.addTaskEventListener(this)
      }
      val power = getSystemService(PowerManager::class.java)
      val lock = wakeLock ?: power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Lumen:Reply").also {
        it.setReferenceCounted(false)
        wakeLock = it
      }
      lock.acquire(170_000)
      val data = Arguments.createMap().apply { putString("id", replyId) }
      val task = context.startTask(HeadlessJsTaskConfig("LumenReply", data, 165_000, true))
      tasks.add(task)
      pendingStarts.remove(replyId)?.resolve(null)
    } catch (error: Exception) {
      if (replyId != null) pendingStarts.remove(replyId)?.reject("BACKGROUND_REPLY_UNAVAILABLE", error)
      if (tasks.isEmpty()) stopSelfResult(startId)
    }
    return START_NOT_STICKY
  }

  private fun showProgress() {
    val channel = "reply-progress"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(channel, "Reply in progress", NotificationManager.IMPORTANCE_LOW)
      )
    }
    val launcher = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val open = PendingIntent.getActivity(this, 0, launcher, PendingIntent.FLAG_IMMUTABLE)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, channel)
      else Notification.Builder(this)
    val notification = builder.setSmallIcon(android.R.drawable.stat_notify_more)
      .setContentTitle("Lumen is working on a reply")
      .setOngoing(true)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setContentIntent(open)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) notification.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_DEFERRED)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(4201, notification.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
    } else {
      startForeground(4201, notification.build())
    }
  }

  override fun onHeadlessJsTaskStart(taskId: Int) {}

  override fun onHeadlessJsTaskFinish(taskId: Int) {
    if (tasks.remove(taskId) && tasks.isEmpty()) stopSelfResult(latestStartId)
  }

  override fun onTimeout(startId: Int) { stopSelf(startId) }
  override fun onTimeout(startId: Int, fgsType: Int) { stopSelf(startId) }

  override fun onDestroy() {
    taskContext?.let { context ->
      context.removeTaskEventListener(this)
      for (task in tasks) context.finishTask(task)
    }
    tasks.clear()
    wakeLock?.let { if (it.isHeld) it.release() }
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
