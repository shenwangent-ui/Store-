plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.shenall.store"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.shenall.store"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "2.0.0"

        // Live Web Store URL — keeps web and Android app synchronized in real time
        buildConfigField(
            "String",
            "STORE_URL",
            "\"https://ais-pre-22qvp5ah3ez4cc6a45vxax-74288553499.asia-southeast1.run.app/?client=android\""
        )
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
