package com.jamupstream.lumen

import android.os.Build
import android.view.WindowInsets
import android.view.animation.DecelerateInterpolator
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager

internal class PredictiveSheetPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = emptyList()

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) listOf(PredictiveSheetManager()) else emptyList()
}

@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
internal class PredictiveSheetManager : ReactViewManager() {
  override fun getName() = "LumenPredictiveSheet"

  override fun createViewInstance(context: ThemedReactContext): ReactViewGroup = PredictiveSheetView(context)

  @ReactProp(name = "previewEnabled", defaultBoolean = true)
  fun setPreviewEnabled(view: ReactViewGroup, enabled: Boolean) {
    (view as PredictiveSheetView).previewEnabled = enabled
  }

  override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any> =
    (super.getExportedCustomDirectEventTypeConstants() ?: emptyMap()) +
      (SheetBackEvent.NAME to mapOf("registrationName" to "onSheetBackCommit"))
}

@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
private class PredictiveSheetView(private val reactContext: ThemedReactContext) : ReactViewGroup(reactContext) {
  var previewEnabled = true
  private var dispatcher: OnBackInvokedDispatcher? = null
  private var keyboardWasVisible = false
  private val restoreCurve = DecelerateInterpolator()

  private val callback = object : OnBackAnimationCallback {
    override fun onBackStarted(backEvent: BackEvent) {
      keyboardWasVisible = keyboardVisible()
      animate().cancel()
      pivotX = width / 2f
      pivotY = height.toFloat()
    }

    override fun onBackProgressed(backEvent: BackEvent) {
      if (!previewEnabled || keyboardWasVisible) return
      val progress = backEvent.progress.coerceIn(0f, 1f)
      scaleX = 1f - .1f * progress
      scaleY = 1f - .045f * progress
    }

    override fun onBackCancelled() {
      keyboardWasVisible = false
      restorePreview()
    }

    override fun onBackInvoked() {
      val hideKeyboard = keyboardWasVisible || keyboardVisible()
      keyboardWasVisible = false
      restorePreview()
      if (hideKeyboard) {
        windowInsetsController?.hide(WindowInsets.Type.ime())
        return
      }
      UIManagerHelper.getEventDispatcher(reactContext)?.dispatchEvent(
        SheetBackEvent(UIManagerHelper.getSurfaceId(reactContext), id),
      )
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    post { registerBackCallback() }
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (hasWindowFocus) {
      registerBackCallback()
    } else {
      unregisterBackCallback()
      restorePreview()
    }
  }

  override fun onApplyWindowInsets(insets: WindowInsets): WindowInsets {
    // The IME owns predictive progress while it is visible in this window.
    if (insets.isVisible(WindowInsets.Type.ime())) unregisterBackCallback()
    else registerBackCallback(imeVisible = false)
    return super.onApplyWindowInsets(insets)
  }

  override fun onDetachedFromWindow() {
    unregisterBackCallback()
    animate().cancel()
    scaleX = 1f
    scaleY = 1f
    keyboardWasVisible = false
    super.onDetachedFromWindow()
  }

  private fun registerBackCallback(imeVisible: Boolean = keyboardVisible()) {
    if (!isAttachedToWindow || !hasWindowFocus() || dispatcher != null || imeVisible) return
    dispatcher = findOnBackInvokedDispatcher()?.also {
      // The dialog's default callback only sees release. Give the visible sheet gesture progress.
      it.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_OVERLAY, callback)
    }
  }

  private fun unregisterBackCallback() {
    dispatcher?.unregisterOnBackInvokedCallback(callback)
    dispatcher = null
  }

  private fun keyboardVisible() = rootWindowInsets?.isVisible(WindowInsets.Type.ime()) == true

  private fun restorePreview() {
    animate().cancel()
    if (scaleX != 1f || scaleY != 1f) {
      animate().scaleX(1f).scaleY(1f).setDuration(160L).setInterpolator(restoreCurve).start()
    }
  }
}

private class SheetBackEvent(surfaceId: Int, viewTag: Int) : Event<SheetBackEvent>(surfaceId, viewTag) {
  override fun getEventName() = NAME

  override fun getEventData(): WritableMap = Arguments.createMap()

  companion object {
    const val NAME = "topSheetBackCommit"
  }
}
