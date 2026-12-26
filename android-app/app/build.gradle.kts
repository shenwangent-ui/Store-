plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val shenallBaseUrl: String = (
    System.getenv("SHENALL_BASE_URL")?.takeIf { it.isNotBlank() }
        ?: (project.findProperty("SHENALL_BASE_URL") as? String)?.takeIf { it.isNotBlank() }
        ?: "https://shenweb.swplayer.online"
).trim().trimEnd('/')

android {
    namespace = "com.shenall.store"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.shenall.store"
        minSdk = 24
        targetSdk = 34
        versionCode = 12
        versionName = "3.0.9"

        // Owner's official HTTPS domain (no internal preview URLs exposed)
        buildConfigField(
            "String",
            "PRIMARY_BASE_URL",
            "\"$shenallBaseUrl\""
        )
    }

    buildFeatures {
        buildConfig = true
        compose = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }

    signingConfigs {
        create("release") {
            storeFile = file("shenall-release.jks")
            storePassword = System.getenv("SIGNING_STORE_PASSWORD")?.takeIf { it.isNotBlank() } ?: "shenall2026"
            keyAlias = System.getenv("SIGNING_KEY_ALIAS")?.takeIf { it.isNotBlank() } ?: "shenall-key"
            keyPassword = System.getenv("SIGNING_KEY_PASSWORD")?.takeIf { it.isNotBlank() } ?: "shenall2026"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.browser:browser:1.8.0")

    implementation(platform("androidx.compose:compose-bom:2024.06.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    implementation("io.coil-kt:coil-compose:2.7.0")
}
