@echo off
REM Script to manage the Docker containers used for development

if "%1"=="" goto help
if "%1"=="start" goto start
if "%1"=="stop" goto stop
if "%1"=="restart" goto restart
if "%1"=="logs" goto logs
if "%1"=="status" goto status
if "%1"=="clean" goto clean
goto help

:start
echo Starting Docker containers for local development...
docker-compose up -d
echo.
echo Waiting for services to be ready...
timeout /t 5 /nobreak > nul
docker-compose ps
echo.
echo Services are starting. Check status with: docker-dev.bat status
goto end

:stop
echo Stopping Docker containers...
docker-compose down
echo Containers stopped.
goto end

:restart
echo Restarting Docker containers...
docker-compose restart
echo.
docker-compose ps
goto end

:logs
if "%2"=="" (
    echo Showing logs for all services...
    docker-compose logs -f
) else (
    echo Showing logs for %2...
    docker-compose logs -f %2
)
goto end

:status
echo Docker containers status:
docker-compose ps
echo.
echo Testing connections...
echo.
echo Testing PostgreSQL...
docker exec postgres-trackwise pg_isready -U postgres -d trackwise
echo.
echo Testing Redis...
docker exec redis-trackwise redis-cli ping
goto end

:clean
echo WARNING: This will remove all containers and volumes!
set /p confirm="Are you sure? (yes/no): "
if /i "%confirm%"=="yes" (
    echo Stopping and removing containers and volumes...
    docker-compose down -v
    echo Done. All data has been removed.
) else (
    echo Cancelled.
)
goto end

:help
echo Usage: docker-dev.bat [command]
echo.
echo Commands:
echo   start    - Start all Docker containers
echo   stop     - Stop all Docker containers
echo   restart  - Restart all Docker containers
echo   logs     - Show logs (use 'logs postgres' or 'logs redis' for specific service)
echo   status   - Show status and test connections
echo   clean    - Remove all containers and volumes (WARNING: deletes data)
echo.
echo Examples:
echo   docker-dev.bat start
echo   docker-dev.bat logs postgres
echo   docker-dev.bat status
goto end

:end
