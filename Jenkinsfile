pipeline {
    agent any
    environment {
        NODE_ENV = 'production'
        API_PORT = '3001'
        DB_PATH = './data/die_casting.sqlite'
    }
    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }
        stage('Install Dependencies') {
            steps {
                sh 'npm ci'
            }
        }
        stage('Type Check') {
            steps {
                sh 'npm run check'
            }
        }
        stage('Run Tests') {
            steps {
                sh 'npm test'
            }
            post {
                always {
                    junit 'test-reports/**/*.xml'
                }
            }
        }
        stage('Build Frontend') {
            steps {
                sh 'npm run build'
            }
        }
        stage('Material Library Sync') {
            when {
                expression { return fileExists('data/materials_update.json') }
            }
            steps {
                script {
                    echo 'Syncing material parameter library...'
                    sh 'node scripts/sync-materials.mjs data/materials_update.json'
                }
            }
        }
        stage('Run Database Migrations') {
            steps {
                sh 'node scripts/run-migrations.mjs'
            }
        }
        stage('Deploy to Staging') {
            when {
                branch 'main'
            }
            steps {
                echo 'Deploying to staging environment...'
                sh 'cp -r dist/* /var/www/mold-monitor/staging/'
            }
        }
        stage('API Health Check') {
            when {
                branch 'main'
            }
            steps {
                script {
                    def response = sh(
                        script: 'curl -s http://localhost:3001/api/health',
                        returnStatus: true
                    )
                    if (response != 0) {
                        error('API health check failed')
                    }
                }
            }
        }
    }
    post {
        success {
            emailext (
                subject: "Build Success: ${env.JOB_NAME} - Build #${env.BUILD_NUMBER}",
                body: "Build completed successfully!\n\nBuild: ${env.BUILD_URL}\nBranch: ${env.BRANCH_NAME}",
                to: 'engineering@company.com'
            )
        }
        failure {
            emailext (
                subject: "Build FAILED: ${env.JOB_NAME} - Build #${env.BUILD_NUMBER}",
                body: "Build failed!\n\nBuild: ${env.BUILD_URL}\nBranch: ${env.BRANCH_NAME}\n\nCheck console output for details.",
                to: 'engineering@company.com'
            )
        }
    }
}
