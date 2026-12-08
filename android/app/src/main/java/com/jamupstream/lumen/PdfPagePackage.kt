package com.jamupstream.lumen

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.roundToInt

internal class PdfPagePackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(PdfPageModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

internal class PdfPageModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()

  override fun getName() = "LumenPdfPage"

  @ReactMethod
  fun render(id: String, inline: String?, index: Int, promise: Promise) {
    worker.execute {
      try {
        require(id.matches(Regex("[a-z0-9-]+")))
        openPdf(id, inline).use { pdf ->
          pdf.openPage(index).use { page ->
            val scale = 1440.0 / maxOf(page.width, page.height)
            val width = (page.width * scale).roundToInt().coerceAtLeast(1)
            val height = (page.height * scale).roundToInt().coerceAtLeast(1)
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            try {
              bitmap.eraseColor(Color.WHITE)
              page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              val bytes = ByteArrayOutputStream()
              check(bitmap.compress(Bitmap.CompressFormat.JPEG, 90, bytes))
              promise.resolve(Arguments.createMap().apply {
                putString("uri", "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP))
                putDouble("aspectRatio", width.toDouble() / height)
                putInt("pageCount", pdf.pageCount)
              })
            } finally {
              bitmap.recycle()
            }
          }
        }
      } catch (error: Exception) {
        promise.reject("PDF_PREVIEW_FAILED", "Could not display this PDF page.", error)
      }
    }
  }

  private fun openPdf(id: String, inline: String?): PdfRenderer {
    val descriptor = if (inline == null) {
      ParcelFileDescriptor.open(File(context.filesDir, "lumen-media/$id.pdf"), ParcelFileDescriptor.MODE_READ_ONLY)
    } else {
      val temporary = File.createTempFile("private-pdf-", ".pdf", context.cacheDir)
      try {
        temporary.writeBytes(Base64.decode(inline, Base64.NO_WRAP))
        ParcelFileDescriptor.open(temporary, ParcelFileDescriptor.MODE_READ_ONLY)
      } finally {
        temporary.delete()
      }
    }
    return try {
      PdfRenderer(descriptor)
    } catch (error: Exception) {
      descriptor.close()
      throw error
    }
  }

  override fun invalidate() {
    worker.shutdown()
    super.invalidate()
  }
}
