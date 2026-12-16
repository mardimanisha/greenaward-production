import { Controller, Get } from '@nestjs/common';
import { ENGINE_MAX } from '@gaf/scoring-engine';
import { Public } from '../../auth/access.decorators';
import { DatabaseService } from '../../database/database.service';

@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  /** Says the API is running and whether it reaches the database. `engineMax` shows the shared scoring package is part of the build. */
  @Get()
  @Public()
  async check() {
    return { status: 'ok', database: await this.database.state(), scoring: { engineMax: ENGINE_MAX } };
  }
}
